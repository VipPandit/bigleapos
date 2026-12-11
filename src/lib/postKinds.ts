export type PostMediaKind = "reel" | "carousel" | "image";

export function getPostKind(post: any): PostMediaKind {
  if (!post) return "image";
  const format = String(post.postFormat || "").toLowerCase();
  const ctype = String(post.contentType || "").toLowerCase();
  const platform = String(post.platform || "").toLowerCase();
  const topic = String(post.topic || "").toLowerCase();
  const combinedFormat = `${format} ${ctype}`;

  if (
    /\b(reel|reels|short|shorts|video)\b/i.test(combinedFormat) ||
    post.mediaType === "video" ||
    /\b(reel|reels|short|shorts)\b/i.test(platform) ||
    /^(reel|video)\b|\b(reel|video)\s*[:\-–]/i.test(topic)
  ) {
    return "reel";
  }

  if (
    /\b(carousel|crousel|carousels|slides|multi-slide|slide deck)\b/i.test(`${combinedFormat} ${topic}`) ||
    post.mediaType === "carousel" ||
    (Array.isArray(post.carouselSlideItems) && post.carouselSlideItems.length >= 2)
  ) {
    return "carousel";
  }

  return "image";
}
