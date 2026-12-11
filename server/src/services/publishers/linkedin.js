export async function publishLinkedIn({ post, credentials }) {
  const { accessToken, authorUrn } = credentials || {};
  if (!accessToken || !authorUrn) {
    throw new Error("LinkedIn requires accessToken and authorUrn (e.g. urn:li:organization:12345 or urn:li:person:abc)");
  }

  const body = {
    author: authorUrn,
    commentary: post.caption || post.topic,
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  if (post.media_url && post.media_url.startsWith("http")) {
    body.content = {
      article: {
        source: post.media_url,
        title: post.topic,
      },
    };
  }

  const res = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "LinkedIn-Version": "202411",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }

  if (!res.ok) {
    throw new Error(`LinkedIn API error (${res.status}): ${json.message || text}`);
  }

  const restliId = res.headers.get("x-restli-id") || json.id || `li_${Date.now()}`;
  return {
    platformPostId: restliId,
    postUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(restliId)}`,
    response: json,
  };
}
