export async function publishInstagram({ post, credentials }) {
  const { igUserId, accessToken } = credentials || {};
  if (!igUserId || !accessToken) {
    throw new Error("Instagram requires igUserId and Meta Graph accessToken");
  }
  if (!post.media_url || !post.media_url.startsWith("http")) {
    throw new Error("Instagram Graph API requires a publicly reachable media_url (HTTPS image or video)");
  }

  const isVideo = post.media_type === "video";
  const createParams = new URLSearchParams();
  createParams.set("access_token", accessToken);
  createParams.set("caption", post.caption || post.topic);
  if (isVideo) {
    createParams.set("media_type", "REELS");
    createParams.set("video_url", post.media_url);
  } else {
    createParams.set("image_url", post.media_url);
  }

  const containerRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: createParams.toString(),
    }
  );
  const container = await containerRes.json().catch(() => ({}));
  if (!containerRes.ok || container.error || !container.id) {
    throw new Error(`Instagram container error: ${container?.error?.message || JSON.stringify(container)}`);
  }

  const publishParams = new URLSearchParams();
  publishParams.set("creation_id", container.id);
  publishParams.set("access_token", accessToken);

  const publishRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: publishParams.toString(),
    }
  );
  const published = await publishRes.json().catch(() => ({}));
  if (!publishRes.ok || published.error || !published.id) {
    throw new Error(`Instagram publish error: ${published?.error?.message || JSON.stringify(published)}`);
  }

  let postUrl = `https://www.instagram.com/`;
  try {
    const linkRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(published.id)}?fields=permalink&access_token=${encodeURIComponent(accessToken)}`
    );
    const linkJson = await linkRes.json();
    if (linkJson?.permalink) postUrl = linkJson.permalink;
  } catch {
    // permalink lookup is best-effort
  }

  return {
    platformPostId: published.id,
    postUrl,
    response: published,
  };
}
