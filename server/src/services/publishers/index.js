import { Client, Post, PublishingLog, SocialAccount, Workflow, AutomationLog } from "../../models/index.js";
import { decryptJson } from "../../utils/crypto.js";
import { publishLinkedIn } from "./linkedin.js";
import { publishFacebook } from "./facebook.js";
import { publishInstagram } from "./instagram.js";
import { publishX } from "./x.js";
import { publishYouTube } from "./youtube.js";
import { publishGoogleBusiness } from "./googleBusiness.js";

const PLATFORM_HANDLERS = {
  LinkedIn: publishLinkedIn,
  "LinkedIn Personal": publishLinkedIn,
  Facebook: publishFacebook,
  Instagram: publishInstagram,
  X: publishX,
  YouTube: publishYouTube,
  Threads: publishInstagram,
  "Google Business": publishGoogleBusiness,
};

function validatePayloadForPlatform(post) {
  const caption = (post.caption || post.topic || "").trim();
  if (!caption) {
    throw new Error("Post caption/content cannot be empty");
  }
  if (post.platform === "X" && caption.length > 280) {
    throw new Error(`X post exceeds 280 characters (${caption.length})`);
  }
  if (post.platform === "Threads" && caption.length > 500) {
    throw new Error(`Threads post exceeds 500 characters (${caption.length})`);
  }
  if (post.platform === "Instagram" && !post.mediaUrl) {
    return { warning: "Instagram live API requires a mediaUrl (image or video)." };
  }
  return {};
}

export async function dispatchPostPublish(postId, { force = false } = {}) {
  const post = await Post.findOne({ id: postId });
  if (!post) throw new Error(`Post ${postId} not found`);

  if (post.status === "published" && post.platformPostId && !force) {
    return { skipped: true, reason: "Already published", post };
  }

  const client = await Client.findOne({ id: post.clientId });
  if (client?.publishingPaused) {
    throw new Error(`Publishing is paused for ${client.name}`);
  }

  const account = await SocialAccount.findOne({ clientId: post.clientId, platform: post.platform });
  const mode = account?.mode || "sandbox";
  const credentials = account?.encryptedCredentials ? decryptJson(account.encryptedCredentials) : {};

  if (account?.status === "token_expired" && mode === "live") {
    throw new Error(`Authentication token expired for ${post.clientName} (${post.platform})`);
  }

  const requestSummary = {
    postId: post.id,
    clientId: post.clientId,
    platform: post.platform,
    topic: post.topic,
    captionLength: (post.caption || "").length,
    hasMedia: Boolean(post.mediaUrl),
    mode,
  };

  try {
    const validation = validatePayloadForPlatform(post);
    let result;

    if (mode === "sandbox") {
      const slug = post.id.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const mockId = `api_${post.platform.toLowerCase().replace(/\s+/g, "")}_${Date.now()}`;
      const urlMap = {
        LinkedIn: `https://www.linkedin.com/feed/update/${mockId}`,
        "LinkedIn Personal": `https://www.linkedin.com/in/feed/update/${mockId}`,
        Instagram: `https://www.instagram.com/p/${slug}/`,
        Facebook: `https://www.facebook.com/${account?.accountId || "page"}/posts/${mockId}`,
        X: `https://x.com/i/web/status/${Date.now()}`,
        YouTube: `https://www.youtube.com/watch?v=${mockId.slice(0, 11)}`,
        Threads: `https://www.threads.net/t/${slug}`,
        "Google Business": `https://business.google.com/posts/l/${mockId}`,
      };
      result = {
        platformPostId: mockId,
        postUrl: urlMap[post.platform] || `https://bigleap.local/posts/${post.id}`,
        response: {
          simulated: true,
          note: "Published via Direct API Sandbox mode. Switch account to Live and add platform OAuth credentials to push to the real social network.",
          validation,
        },
      };
    } else {
      const handler = PLATFORM_HANDLERS[post.platform];
      if (!handler) throw new Error(`Unsupported publishing platform: ${post.platform}`);
      result = await handler({
        post: { ...post.toObject(), media_url: post.mediaUrl, media_type: post.mediaType },
        credentials,
        account,
      });
    }

    const nowIso = new Date().toISOString();
    post.status = "published";
    post.versionLocked = true;
    post.platformPostId = result.platformPostId;
    post.postUrl = result.postUrl;
    post.publishedAt = nowIso;
    post.errorMessage = "";
    await post.save();

    await PublishingLog.create({
      postId: post.id,
      clientId: post.clientId,
      platform: post.platform,
      mode,
      status: "success",
      platformPostId: result.platformPostId,
      postUrl: result.postUrl,
      requestPayload: JSON.stringify(requestSummary),
      responsePayload: JSON.stringify(result.response || {}),
      executedAt: nowIso,
    });

    await Workflow.updateMany({ id: { $in: ["WF-17", "WF-22"] } }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });
    return { skipped: false, post: post.toObject(), result, mode };
  } catch (err) {
    const errMsg = err?.message || String(err);
    post.status = "failed";
    post.errorMessage = errMsg;
    post.retryCount = (post.retryCount || 0) + 1;
    await post.save();

    await PublishingLog.create({
      postId: post.id,
      clientId: post.clientId,
      platform: post.platform,
      mode,
      status: "failed",
      requestPayload: JSON.stringify(requestSummary),
      errorMessage: errMsg,
      executedAt: new Date().toISOString(),
    });

    await AutomationLog.create({
      workflowId: "WF-17",
      clientId: post.clientId,
      status: "error",
      message: `Publish failed for ${post.id} (${post.platform}): ${errMsg}`,
    });

    throw err;
  }
}
