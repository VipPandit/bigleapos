import mongoose from "mongoose";

const { Schema } = mongoose;

const BrandLogoVariantSchema = new Schema(
  {
    id: { type: String, required: true },
    label: { type: String, default: "Color Logo" },
    variant: { type: String, default: "color" }, // transparent | color | white | dark | icon
    url: { type: String, required: true },
    fileId: { type: String, default: "" },
    fileName: { type: String, default: "" },
    isDefault: { type: Boolean, default: false },
  },
  { _id: false }
);

const ClientSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    logo: { type: String, required: true },
    industry: { type: String, default: "General" },
    platforms: { type: [String], default: [] },
    progress: { type: Number, default: 0 },
    postsThisMonth: { type: Number, default: 20 },
    status: { type: String, default: "on-track" },
    pilot: { type: Boolean, default: false },
    color: { type: String, default: "#2563eb" },
    secondaryColor: { type: String, default: "#0f172a" },
    publishingPaused: { type: Boolean, default: false },
    website: { type: String, default: "" },
    logoUrl: { type: String, default: "" },
    logos: { type: [BrandLogoVariantSchema], default: [] },
    imageStylePreference: { type: String, default: "" },
    imageDos: { type: String, default: "" },
    imageDonts: { type: String, default: "" },
    guidelines: { type: String, default: "" },
    markets: { type: String, default: "Global" },
    language: { type: String, default: "English" },
    usps: { type: String, default: "" },
    restrictedWords: { type: String, default: "" },
    competitors: { type: [String], default: [] },
    clientApprovalEnabled: { type: Boolean, default: true },
    monthlyBudgetInr: { type: Number, default: 2500 },
    contactEmail: { type: String, default: "" },
    contactWhatsapp: { type: String, default: "" },
    pmStatus: { type: String, default: "active" }, // planning | active | on-hold | completed
    pmPriority: { type: String, default: "medium" }, // urgent | high | medium | low
    pmLead: { type: String, default: "" },
    pmStartDate: { type: String, default: "" },
    pmDueDate: { type: String, default: "" },
    pmDescription: { type: String, default: "" },
  },
  { timestamps: true }
);

const BrandKnowledgeSchema = new Schema(
  {
    clientId: { type: String, required: true, index: true },
    folder: { type: String, required: true },
    category: { type: String, default: "Brand Guidelines" },
    title: { type: String, required: true },
    content: { type: String, default: "" },
    status: { type: String, default: "verified" }, // extracted | proposed | verified | active | archived
    source: { type: String, default: "Manual entry" },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

const ClientFileSchema = new Schema(
  {
    clientId: { type: String, required: true, index: true },
    folder: { type: String, default: "01 Brand Guidelines" },
    originalName: { type: String, required: true },
    storedName: { type: String, required: true },
    filePath: { type: String, required: true },
    mimeType: { type: String, default: "" },
    fileExt: { type: String, default: "" },
    sizeBytes: { type: Number, default: 0 },
    extractedText: { type: String, default: "" },
    structuredJson: { type: String, default: "" },
    rowCount: { type: Number, default: 0 },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    cloudinaryResourceType: { type: String, default: "" },
  },
  { timestamps: true }
);

const SocialAccountSchema = new Schema(
  {
    clientId: { type: String, required: true, index: true },
    platform: { type: String, required: true },
    accountName: { type: String, default: "" },
    accountId: { type: String, default: "" },
    mode: { type: String, default: "sandbox" },
    encryptedCredentials: { type: String, default: "" },
    status: { type: String, default: "connected" },
    lastVerifiedAt: { type: String, default: null },
  },
  { timestamps: true }
);
SocialAccountSchema.index({ clientId: 1, platform: 1 }, { unique: true });

const PostSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    clientId: { type: String, required: true, index: true },
    clientName: { type: String, required: true },
    platform: { type: String, required: true, index: true },
    topic: { type: String, required: true },
    caption: { type: String, default: "" },
    contentType: { type: String, default: "" },
    postFormat: { type: String, default: "" },
    cta: { type: String, default: "" },
    dayLabel: { type: String, default: "" },
    parentGroupId: { type: String, default: "", index: true },
    distributionMode: { type: String, default: "independent" }, // same | adapted | independent | mixed
    isLinked: { type: Boolean, default: false },
    pillar: { type: String, default: "" },
    objective: { type: String, default: "" },
    keywords: { type: [String], default: [] },
    creativeBrief: { type: String, default: "" },
    carouselSlides: { type: [String], default: [] },
    carouselSlideCount: { type: Number, default: 5 },
    carouselSlideItems: {
      type: [
        {
          slideNumber: { type: Number, required: true },
          headline: { type: String, default: "" },
          body: { type: String, default: "" },
          visualPrompt: { type: String, default: "" },
          mediaUrl: { type: String, default: "" },
          logoVariantUsed: { type: String, default: "" },
        },
      ],
      default: [],
    },
    reelDuration: { type: String, default: "30s" },
    reelScenes: {
      type: [
        {
          sceneNumber: { type: Number, required: true },
          durationSec: { type: Number, default: 6 },
          captionText: { type: String, default: "" },
          voiceover: { type: String, default: "" },
          visualPrompt: { type: String, default: "" },
          mediaUrl: { type: String, default: "" },
        },
      ],
      default: [],
    },
    script: { type: String, default: "" },
    researchSourceIds: { type: [String], default: [] },
    publishMode: { type: String, default: "auto" }, // auto | manual
    mediaUrl: { type: String, default: "" },
    mediaType: { type: String, default: "none" },
    cloudinaryPublicId: { type: String, default: "" },
    cloudinaryResourceType: { type: String, default: "" },
    scheduledDate: { type: String, required: true },
    scheduledTime: { type: String, default: "10:00" },
    scheduledAt: { type: String, required: true, index: true },
    timezone: { type: String, default: "Asia/Kolkata" },
    status: { type: String, default: "draft", index: true },
    assignee: { type: String, default: "AI" },
    assignedUserId: { type: String, default: null },
    imagePrompt: { type: String, default: "" },
    imageStyle: { type: String, default: "" },
    imageDos: { type: String, default: "" },
    imageDonts: { type: String, default: "" },
    logoVariantUsed: { type: String, default: "" },
    calendarApproved: { type: Boolean, default: false },
    titleMaxWords: { type: Number, default: 0 },
    captionMaxWords: { type: Number, default: 0 },
    hashtagCount: { type: Number, default: 0 },
    approvalToken: { type: String, default: "" },
    aiScore: { type: Number, default: 0 },
    version: { type: Number, default: 1 },
    versionLocked: { type: Boolean, default: false },
    platformPostId: { type: String, default: "" },
    postUrl: { type: String, default: "" },
    publishedAt: { type: String, default: null },
    errorMessage: { type: String, default: "" },
    retryCount: { type: Number, default: 0 },
    reminder24hSent: { type: Boolean, default: false },
    escalated48h: { type: Boolean, default: false },
    approvalRequestedAt: { type: String, default: null },
  },
  { timestamps: true }
);

const ContentVersionSchema = new Schema(
  {
    postId: { type: String, required: true, index: true },
    version: { type: Number, required: true },
    topic: { type: String, required: true },
    caption: { type: String, default: "" },
    mediaUrl: { type: String, default: "" },
    changedBy: { type: String, default: "System" },
    changeNote: { type: String, default: "" },
  },
  { timestamps: true }
);

const ApprovalSchema = new Schema(
  {
    postId: { type: String, required: true, index: true },
    stage: { type: String, required: true },
    approver: { type: String, required: true },
    decision: { type: String, required: true },
    comment: { type: String, default: "" },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

const PublishingLogSchema = new Schema(
  {
    postId: { type: String, required: true, index: true },
    clientId: { type: String, required: true, index: true },
    platform: { type: String, required: true },
    mode: { type: String, default: "sandbox" },
    status: { type: String, required: true },
    platformPostId: { type: String, default: "" },
    postUrl: { type: String, default: "" },
    requestPayload: { type: String, default: "{}" },
    responsePayload: { type: String, default: "{}" },
    errorMessage: { type: String, default: "" },
    executedAt: { type: String, default: () => new Date().toISOString() },
  },
  { timestamps: true }
);

const TaskSubtaskSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    done: { type: Boolean, default: false },
  },
  { _id: false }
);

const TaskCommentSchema = new Schema(
  {
    id: { type: String, required: true },
    author: { type: String, required: true },
    text: { type: String, required: true },
    createdAt: { type: String, default: () => new Date().toISOString() },
  },
  { _id: false }
);

const TaskSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    client: { type: String, required: true },
    clientId: { type: String, default: "", index: true },
    postId: { type: String, default: "" },
    assignee: { type: String, required: true },
    assignedUserId: { type: String, default: "", index: true },
    createdById: { type: String, default: "" },
    createdByName: { type: String, default: "" },
    priority: { type: String, default: "medium" },
    due: { type: String, default: "Today" },
    startDate: { type: String, default: "" },
    status: { type: String, default: "pending" },
    stage: { type: String, default: "todo" }, // backlog | todo | in-progress | review | done
    estimatedHours: { type: Number, default: 0 },
    loggedHours: { type: Number, default: 0 },
    labels: { type: [String], default: [] },
    milestoneId: { type: String, default: "" },
    subtasks: { type: [TaskSubtaskSchema], default: [] },
    comments: { type: [TaskCommentSchema], default: [] },
  },
  { timestamps: true }
);

const MilestoneSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    clientId: { type: String, required: true, index: true },
    clientName: { type: String, default: "" },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    startDate: { type: String, default: "" },
    dueDate: { type: String, default: "" },
    status: { type: String, default: "in-progress" }, // planned | in-progress | completed | delayed
    owner: { type: String, default: "" },
    progress: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const TimeLogSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    clientId: { type: String, required: true, index: true },
    clientName: { type: String, default: "" },
    taskId: { type: String, default: "", index: true },
    taskTitle: { type: String, default: "" },
    userId: { type: String, default: "" },
    userName: { type: String, required: true },
    hours: { type: Number, required: true },
    date: { type: String, required: true },
    note: { type: String, default: "" },
    billable: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const TeamMemberSchema = new Schema(
  {
    name: { type: String, required: true },
    role: { type: String, required: true },
    avatar: { type: String, required: true },
    clients: { type: [String], default: [] },
    tasksCount: { type: Number, default: 0 },
    email: { type: String, default: "" },
  },
  { timestamps: true }
);

const AiRunSchema = new Schema(
  {
    agent: { type: String, required: true, index: true },
    provider: { type: String, default: "" },
    model: { type: String, default: "" },
    taskType: { type: String, default: "" },
    clientId: { type: String, default: "" },
    postId: { type: String, default: "" },
    workflowId: { type: String, default: "" },
    promptSummary: { type: String, default: "" },
    outputSummary: { type: String, default: "" },
    score: { type: Number, default: null },
    latencyMs: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    costInr: { type: Number, default: 0 },
    status: { type: String, default: "success" },
  },
  { timestamps: true }
);

const WorkflowSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    trigger: { type: String, required: true },
    status: { type: String, default: "active" },
    runs: { type: Number, default: 0 },
    lastRun: { type: String, default: "Never" },
  },
  { timestamps: true }
);

const AutomationLogSchema = new Schema(
  {
    workflowId: { type: String, required: true },
    clientId: { type: String, default: "" },
    status: { type: String, required: true },
    message: { type: String, required: true },
  },
  { timestamps: true }
);

const SettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    valueEncrypted: { type: String, required: true },
    isSecret: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const UserSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, default: "user" },
    jobTitle: { type: String, default: "Social Media Executive" },
    assignedClients: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    lastSeenAt: { type: String, default: "" },
    activeTodayDate: { type: String, default: "" }, // YYYY-MM-DD in Asia/Kolkata
    activeTodaySeconds: { type: Number, default: 0 },
    activeTotalSeconds: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const SessionSchema = new Schema(
  {
    token: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

const ReelPlanSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    clientId: { type: String, required: true, index: true },
    clientName: { type: String, default: "" },
    platform: { type: String, default: "Instagram Reels" },
    title: { type: String, required: true },
    topic: { type: String, default: "" },
    duration: { type: String, default: "30s" },
    tone: { type: String, default: "Engaging & Educational" },
    hook: { type: String, default: "" },
    script: { type: String, default: "" },
    scenes: { type: [String], default: [] },
    voiceover: { type: String, default: "" },
    caption: { type: String, default: "" },
    hashtags: { type: [String], default: [] },
    cta: { type: String, default: "" },
    scheduledDate: { type: String, default: "" },
    status: { type: String, default: "idea" },
    assignee: { type: String, default: "" },
  },
  { timestamps: true }
);

export const Client = mongoose.models.Client || mongoose.model("Client", ClientSchema);
export const BrandKnowledge = mongoose.models.BrandKnowledge || mongoose.model("BrandKnowledge", BrandKnowledgeSchema);
export const ClientFile = mongoose.models.ClientFile || mongoose.model("ClientFile", ClientFileSchema);
export const SocialAccount = mongoose.models.SocialAccount || mongoose.model("SocialAccount", SocialAccountSchema);
export const Post = mongoose.models.Post || mongoose.model("Post", PostSchema);
export const ContentVersion = mongoose.models.ContentVersion || mongoose.model("ContentVersion", ContentVersionSchema);
export const Approval = mongoose.models.Approval || mongoose.model("Approval", ApprovalSchema);
export const PublishingLog = mongoose.models.PublishingLog || mongoose.model("PublishingLog", PublishingLogSchema);
export const Task = mongoose.models.Task || mongoose.model("Task", TaskSchema);
export const TeamMember = mongoose.models.TeamMember || mongoose.model("TeamMember", TeamMemberSchema);
export const Milestone = mongoose.models.Milestone || mongoose.model("Milestone", MilestoneSchema);
export const TimeLog = mongoose.models.TimeLog || mongoose.model("TimeLog", TimeLogSchema);
export const AiRun = mongoose.models.AiRun || mongoose.model("AiRun", AiRunSchema);
export const Workflow = mongoose.models.Workflow || mongoose.model("Workflow", WorkflowSchema);
export const AutomationLog = mongoose.models.AutomationLog || mongoose.model("AutomationLog", AutomationLogSchema);
export const Setting = mongoose.models.Setting || mongoose.model("Setting", SettingSchema);
export const User = mongoose.models.User || mongoose.model("User", UserSchema);
export const Session = mongoose.models.Session || mongoose.model("Session", SessionSchema);
export const ReelPlan = mongoose.models.ReelPlan || mongoose.model("ReelPlan", ReelPlanSchema);

const ResearchReportSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    clientId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    geography: { type: String, default: "Global" },
    industrySummary: { type: String, default: "" },
    competitorInsights: { type: String, default: "" },
    opportunities: { type: [String], default: [] },
    keywords: { type: [String], default: [] },
    hashtags: { type: [String], default: [] },
    sources: { type: [Schema.Types.Mixed], default: [] },
    gaps: { type: [String], default: [] },
    provider: { type: String, default: "" },
    isLiveData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const MonthlyStrategySchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    clientId: { type: String, required: true, index: true },
    month: { type: String, required: true },
    objectives: { type: [String], default: [] },
    audiences: { type: [String], default: [] },
    pillars: { type: [Schema.Types.Mixed], default: [] },
    formatMix: { type: Schema.Types.Mixed, default: {} },
    frequencies: { type: Schema.Types.Mixed, default: {} },
    postingTimes: { type: Schema.Types.Mixed, default: {} },
    isColdStart: { type: Boolean, default: true },
    status: { type: String, default: "draft" },
    approvedBy: { type: String, default: "" },
  },
  { timestamps: true }
);

const LearningSuggestionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    clientId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    evidence: { type: String, default: "" },
    proposedChange: { type: String, default: "" },
    targetArea: { type: String, default: "pillars" },
    status: { type: String, default: "pending" }, // pending | approved | rejected
    decidedBy: { type: String, default: "" },
    decidedAt: { type: String, default: "" },
  },
  { timestamps: true }
);

const AuditLogSchema = new Schema(
  {
    clientId: { type: String, default: "", index: true },
    userId: { type: String, default: "" },
    userName: { type: String, default: "" },
    action: { type: String, required: true },
    entityType: { type: String, default: "" },
    entityId: { type: String, default: "" },
    details: { type: String, default: "" },
  },
  { timestamps: true }
);

export const ResearchReport = mongoose.models.ResearchReport || mongoose.model("ResearchReport", ResearchReportSchema);
export const MonthlyStrategy = mongoose.models.MonthlyStrategy || mongoose.model("MonthlyStrategy", MonthlyStrategySchema);
export const LearningSuggestion = mongoose.models.LearningSuggestion || mongoose.model("LearningSuggestion", LearningSuggestionSchema);
export const AuditLog = mongoose.models.AuditLog || mongoose.model("AuditLog", AuditLogSchema);

const UserNotificationSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    recipientUserId: { type: String, required: true, index: true },
    recipientName: { type: String, default: "" },
    actorUserId: { type: String, default: "" },
    actorName: { type: String, default: "Team" },
    type: { type: String, default: "task_assigned" }, // task_assigned | task_updated | channel_message | dm_message | project_added
    title: { type: String, required: true },
    message: { type: String, default: "" },
    clientId: { type: String, default: "" },
    projectName: { type: String, default: "" },
    taskId: { type: String, default: "" },
    channelId: { type: String, default: "" },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: String, default: "" },
  },
  { timestamps: true }
);

const ChatChannelSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    slug: { type: String, required: true, index: true },
    type: { type: String, default: "project" }, // general | project | custom | dm
    clientId: { type: String, default: "", index: true },
    clientName: { type: String, default: "" },
    color: { type: String, default: "#4f46e5" },
    description: { type: String, default: "" },
    memberUserIds: { type: [String], default: [] },
    excludedUserIds: { type: [String], default: [] },
    createdById: { type: String, default: "" },
    createdByName: { type: String, default: "" },
    lastMessageAt: { type: String, default: "" },
    lastMessageText: { type: String, default: "" },
    lastSenderName: { type: String, default: "" },
  },
  { timestamps: true }
);

const ChatAttachmentSchema = new Schema(
  {
    id: { type: String, required: true },
    originalName: { type: String, default: "" },
    storedName: { type: String, default: "" },
    url: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    kind: { type: String, default: "file" }, // image | video | audio | file
    sizeBytes: { type: Number, default: 0 },
    cloudinaryPublicId: { type: String, default: "" },
    cloudinaryResourceType: { type: String, default: "" },
    cloudinaryParts: {
      type: [{ url: String, publicId: String, bytes: Number }],
      default: [],
    },
  },
  { _id: false }
);

const ChatReplySchema = new Schema(
  {
    messageId: { type: String, default: "" },
    senderName: { type: String, default: "" },
    text: { type: String, default: "" },
    attachmentName: { type: String, default: "" },
  },
  { _id: false }
);

const ChatReactionSchema = new Schema(
  {
    emoji: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, default: "" },
  },
  { _id: false }
);

const ChatForwardSchema = new Schema(
  {
    messageId: { type: String, default: "" },
    senderName: { type: String, default: "" },
  },
  { _id: false }
);

const ChatMessageSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    channelId: { type: String, required: true, index: true },
    clientId: { type: String, default: "" },
    senderUserId: { type: String, default: "" },
    senderName: { type: String, required: true },
    senderRole: { type: String, default: "user" },
    text: { type: String, default: "" },
    taskId: { type: String, default: "" },
    replyTo: { type: ChatReplySchema, default: null },
    forwardedFrom: { type: ChatForwardSchema, default: null },
    editedAt: { type: String, default: "" },
    seenBy: { type: [String], default: [] },
    reactions: { type: [ChatReactionSchema], default: [] },
    attachments: { type: [ChatAttachmentSchema], default: [] },
  },
  { timestamps: true }
);

export const UserNotification =
  mongoose.models.UserNotification || mongoose.model("UserNotification", UserNotificationSchema);
export const ChatChannel =
  mongoose.models.ChatChannel || mongoose.model("ChatChannel", ChatChannelSchema);
export const ChatMessage =
  mongoose.models.ChatMessage || mongoose.model("ChatMessage", ChatMessageSchema);

const TaskReminderSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, default: "" },
    title: { type: String, required: true },
    note: { type: String, default: "" },
    taskId: { type: String, default: "" },
    clientId: { type: String, default: "" },
    dateStr: { type: String, required: true }, // YYYY-MM-DD
    hour12: { type: Number, default: 10 }, // 1..12
    minute: { type: Number, default: 0 }, // 0..59
    ampm: { type: String, default: "AM" }, // AM | PM
    time24: { type: String, required: true }, // HH:MM
    timezone: { type: String, default: "Asia/Kolkata" },
    remindAt: { type: String, required: true, index: true }, // UTC ISO
    repeat: { type: String, default: "once" }, // once | daily | weekdays | weekly
    status: { type: String, default: "pending", index: true }, // pending | ringing | snoozed | done
    triggered: { type: Boolean, default: false, index: true },
    triggeredAt: { type: String, default: "" },
    completedAt: { type: String, default: "" },
  },
  { timestamps: true }
);

export const TaskReminder =
  mongoose.models.TaskReminder || mongoose.model("TaskReminder", TaskReminderSchema);
