export async function publishGoogleBusiness({ post, credentials }) {
  const { accessToken, locationName } = credentials || {};
  if (!accessToken || !locationName) {
    throw new Error("Google Business requires accessToken and locationName (e.g. accounts/123/locations/456)");
  }

  const body = {
    languageCode: "en",
    summary: (post.caption || post.topic || "").slice(0, 1500),
    topicType: "STANDARD",
  };

  if (post.media_url && post.media_url.startsWith("http")) {
    body.media = [
      {
        mediaFormat: "PHOTO",
        sourceUrl: post.media_url,
      },
    ];
  }

  const res = await fetch(
    `https://mybusiness.googleapis.com/v4/${locationName}/localPosts`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(`Google Business API error (${res.status}): ${data?.error?.message || JSON.stringify(data)}`);
  }

  return {
    platformPostId: data.name || `gbp_${Date.now()}`,
    postUrl: data.searchUrl || "https://business.google.com/",
    response: data,
  };
}
