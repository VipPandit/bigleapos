export async function publishFacebook({ post, credentials }) {
  const { pageId, pageAccessToken } = credentials || {};
  if (!pageId || !pageAccessToken) {
    throw new Error("Facebook requires pageId and pageAccessToken");
  }

  const isPhoto = post.media_type === "image" && post.media_url && post.media_url.startsWith("http");
  const endpoint = isPhoto
    ? `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`
    : `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`;

  const params = new URLSearchParams();
  params.set("access_token", pageAccessToken);
  if (isPhoto) {
    params.set("url", post.media_url);
    params.set("caption", post.caption || post.topic);
  } else {
    params.set("message", post.caption || post.topic);
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(`Facebook Graph API error (${res.status}): ${data?.error?.message || JSON.stringify(data)}`);
  }

  const postId = data.post_id || data.id;
  return {
    platformPostId: postId,
    postUrl: `https://www.facebook.com/${postId}`,
    response: data,
  };
}
