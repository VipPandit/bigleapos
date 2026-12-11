import crypto from "node:crypto";

function percentEncode(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function buildOAuth1Header({ method, url, apiKey, apiSecret, accessToken, accessSecret }) {
  const oauthParams = {
    oauth_consumer_key: apiKey,
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: accessToken,
    oauth_version: "1.0",
  };

  const sortedParams = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(oauthParams[k])}`)
    .join("&");

  const baseString = [method.toUpperCase(), percentEncode(url), percentEncode(sortedParams)].join("&");
  const signingKey = `${percentEncode(apiSecret)}&${percentEncode(accessSecret)}`;
  oauthParams.oauth_signature = crypto.createHmac("sha1", signingKey).update(baseString).digest("base64");

  const headerString = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(oauthParams[k])}"`)
    .join(", ");

  return `OAuth ${headerString}`;
}

export async function publishX({ post, credentials }) {
  const { bearerToken, apiKey, apiSecret, accessToken, accessSecret } = credentials || {};
  const url = "https://api.x.com/2/tweets";
  const text = (post.caption || post.topic || "").slice(0, 280);

  let authHeader = "";
  if (apiKey && apiSecret && accessToken && accessSecret) {
    authHeader = buildOAuth1Header({ method: "POST", url, apiKey, apiSecret, accessToken, accessSecret });
  } else if (bearerToken) {
    authHeader = `Bearer ${bearerToken}`;
  } else {
    throw new Error("X requires either OAuth 2.0 user bearerToken OR OAuth 1.0a (apiKey, apiSecret, accessToken, accessSecret)");
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.data?.id) {
    throw new Error(`X API error (${res.status}): ${data?.detail || data?.title || JSON.stringify(data)}`);
  }

  return {
    platformPostId: data.data.id,
    postUrl: `https://x.com/i/web/status/${data.data.id}`,
    response: data,
  };
}
