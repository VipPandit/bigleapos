async function getGoogleAccessToken(credentials) {
  const { accessToken, refreshToken, clientId, clientSecret } = credentials || {};
  if (refreshToken && clientId && clientSecret) {
    const params = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (tokenRes.ok && tokenJson.access_token) {
      return tokenJson.access_token;
    }
  }
  if (!accessToken) {
    throw new Error("YouTube requires OAuth2 accessToken (or refreshToken + clientId + clientSecret)");
  }
  return accessToken;
}

export async function publishYouTube({ post, credentials }) {
  if (!post.media_url || !post.media_url.startsWith("http")) {
    throw new Error("YouTube Data API v3 requires a downloadable video media_url");
  }

  const token = await getGoogleAccessToken(credentials);

  const videoRes = await fetch(post.media_url);
  if (!videoRes.ok) {
    throw new Error(`Failed to fetch video asset from media_url (${videoRes.status})`);
  }
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer());
  const contentType = videoRes.headers.get("content-type") || "video/mp4";

  const initRes = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(videoBuffer.byteLength),
        "X-Upload-Content-Type": contentType,
      },
      body: JSON.stringify({
        snippet: {
          title: (post.topic || "Big Leap Video").slice(0, 100),
          description: post.caption || post.topic,
          categoryId: "22",
        },
        status: {
          privacyStatus: "public",
          selfDeclaredMadeForKids: false,
        },
      }),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`YouTube resumable init error (${initRes.status}): ${errText}`);
  }

  const uploadUrl = initRes.headers.get("location");
  if (!uploadUrl) {
    throw new Error("YouTube did not return an upload Location header");
  }

  const uploadRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(videoBuffer.byteLength),
    },
    body: videoBuffer,
  });

  const uploaded = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploaded.id) {
    throw new Error(`YouTube upload error (${uploadRes.status}): ${JSON.stringify(uploaded)}`);
  }

  return {
    platformPostId: uploaded.id,
    postUrl: `https://www.youtube.com/watch?v=${uploaded.id}`,
    response: uploaded,
  };
}
