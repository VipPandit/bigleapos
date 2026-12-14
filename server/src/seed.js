import {
  Client,
  BrandKnowledge,
  SocialAccount,
  Post,
  ContentVersion,
  PublishingLog,
  TeamMember,
  Task,
  Workflow,
  Setting,
  User,
} from "./models/index.js";
import { encryptJson } from "./utils/crypto.js";
import { hashPassword } from "./utils/auth.js";

/**
 * Converts a local date + time + timezone into a UTC ISO string.
 */
export function toUtcIso(dateStr, timeStr = "10:00", timezone = "Asia/Kolkata") {
  const offsets = {
    "Asia/Kolkata": "+05:30",
    "Asia/Kolkata (IST)": "+05:30",
    UTC: "+00:00",
    "America/New_York": "-05:00",
  };
  const offset = offsets[timezone] || "+05:30";
  const cleanTime = /^\d{2}:\d{2}$/.test(timeStr) ? `${timeStr}:00` : timeStr || "10:00:00";
  const parsed = new Date(`${dateStr}T${cleanTime}${offset}`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }
  return parsed.toISOString();
}

export async function seedIfEmpty() {
  const count = await Client.countDocuments();
  if (count > 0) return;

  const seedClients = [
    { id: "crm", name: "CRM Masters", logo: "CM", industry: "B2B SaaS", platforms: ["LinkedIn", "Facebook", "Instagram", "X", "YouTube"], progress: 85, postsThisMonth: 24, status: "on-track", pilot: true, color: "#2563eb", contactEmail: "approvals@crmmasters.example", contactWhatsapp: "+919810000001" },
    { id: "mtough", name: "MTOUGH Enterprises", logo: "MT", industry: "Manufacturing", platforms: ["LinkedIn", "Facebook", "Instagram", "YouTube"], progress: 75, postsThisMonth: 20, status: "on-track", pilot: true, color: "#7c3aed", contactEmail: "marketing@mtough.example", contactWhatsapp: "+919810000002" },
    { id: "enkay", name: "Enkay Serviced Apartments", logo: "EN", industry: "Hospitality", platforms: ["Instagram", "Facebook", "LinkedIn", "Google Business"], progress: 90, postsThisMonth: 22, status: "on-track", pilot: true, color: "#0d9488", contactEmail: "team@enkay.example", contactWhatsapp: "+919810000003" },
    { id: "c04", name: "Client 04", logo: "04", industry: "E-commerce", platforms: ["Instagram", "Facebook", "X"], progress: 55, postsThisMonth: 18, status: "at-risk", pilot: false, color: "#dc2626", contactEmail: "brand@client04.example", contactWhatsapp: "+919810000004" },
    { id: "c05", name: "Client 05", logo: "05", industry: "Education", platforms: ["LinkedIn", "Instagram", "YouTube"], progress: 65, postsThisMonth: 20, status: "attention", pilot: false, color: "#d97706", contactEmail: "team@client05.example", contactWhatsapp: "+919810000005" },
    { id: "c06", name: "Client 06", logo: "06", industry: "Healthcare", platforms: ["LinkedIn", "Facebook", "Instagram"], progress: 70, postsThisMonth: 18, status: "attention", pilot: false, color: "#0891b2", contactEmail: "comms@client06.example", contactWhatsapp: "+919810000006" },
    { id: "c07", name: "Client 07", logo: "07", industry: "Finance", platforms: ["LinkedIn", "X", "YouTube"], progress: 60, postsThisMonth: 20, status: "at-risk", pilot: false, color: "#475569", contactEmail: "media@client07.example", contactWhatsapp: "+919810000007" },
    { id: "c08", name: "Client 08", logo: "08", industry: "Real Estate", platforms: ["Instagram", "Facebook", "Google Business"], progress: 60, postsThisMonth: 18, status: "attention", pilot: false, color: "#c13584", contactEmail: "sales@client08.example", contactWhatsapp: "+919810000008" },
  ];

  await Client.insertMany(seedClients);

  const brainFolders = [
    ["01 Brand Guidelines", "Brand Voice & Visual Identity", "Authoritative, clear, practical tone. Avoid hype or unsupported claims. Primary palette & typography aligned with brand guidelines."],
    ["02 Products and Services", "Core Offerings", "Flagship products, key solutions, pricing positioning, and target buyer pain points."],
    ["03 ICP and Competitors", "Ideal Customer Profile & Competitors", "Decision-makers, geographies (India, North America, UAE), and key market differentiators."],
    ["04 Content Strategy", "Content Pillars", "Educational carousels (40%), Case studies (25%), Industry trends (20%), Product showcases (15%)."],
    ["05 Monthly Calendars", "Rolling Calendar Notes", "15-20% buffer reserved for timely industry developments."],
    ["06 Creative Assets", "Asset Guidelines", "1080x1080 square for IG/LI, 16:9 for YouTube, clean high-contrast branding."],
    ["07 Approved Content", "Reference Approved Posts", "Archive of client-approved hooks, CTAs, and high-performing copy."],
    ["08 Performance Reports", "Monthly Benchmarks", "Track reach, engagement rate, saves, shares, and follower velocity."],
    ["09 AI Instructions", "System Guardrails", "Prohibited claims: no guaranteed ROI numbers without case-study proof. Always cite sources for stats."],
  ];

  const brainDocs = [];
  const socialDocs = [];
  for (const c of seedClients) {
    for (const [folder, title, content] of brainFolders) {
      brainDocs.push({ clientId: c.id, folder, title: `${c.name} — ${title}`, content });
    }
    for (const plat of c.platforms) {
      const isFailedDemo = c.id === "c04" && plat === "Facebook";
      socialDocs.push({
        clientId: c.id,
        platform: plat,
        accountName: `${c.name} (${plat})`,
        accountId: `${c.id}_${plat.toLowerCase().replace(/\s+/g, "_")}`,
        mode: "sandbox",
        encryptedCredentials: encryptJson({}),
        status: isFailedDemo ? "token_expired" : "connected",
      });
    }
  }
  await BrandKnowledge.insertMany(brainDocs);
  await SocialAccount.insertMany(socialDocs);

  const futureDate = (daysAhead) => new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);

  const seedPostsRaw = [
    ["CRM-LI-001", "crm", "CRM Masters", "LinkedIn", "CRM automation for growing businesses", "Growing businesses lose 23% of revenue to disconnected sales tools. Here's how to fix it...", "", "none", futureDate(2), "10:00", "Asia/Kolkata", "client-approval", "Priya S.", 92, 1, false, "", "", null, ""],
    ["CRM-LI-002", "crm", "CRM Masters", "LinkedIn", "Customer success story: 40% faster deals", "From spreadsheet chaos to 40% faster deal cycles — a case study in smart CRM adoption.", "", "none", futureDate(3), "11:30", "Asia/Kolkata", "scheduled", "Priya S.", 88, 2, true, "", "", null, ""],
    ["CRM-FB-003", "crm", "CRM Masters", "Facebook", "5 CRM mistakes killing your pipeline", "Here are the 5 silent CRM mistakes slowing down growing sales teams.", "", "none", futureDate(4), "15:00", "Asia/Kolkata", "internal-approval", "Priya S.", 86, 1, false, "", "", null, ""],
    ["CRM-IG-004", "crm", "CRM Masters", "Instagram", "Educational carousel: ROI of CRM", "Swipe through to calculate exactly how much revenue you're leaving on the table ->", "https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=1080", "image", futureDate(5), "09:30", "Asia/Kolkata", "ai-review", "Priya S.", 81, 1, false, "", "", null, ""],
    ["MT-LI-001", "mtough", "MTOUGH Enterprises", "LinkedIn", "Precision manufacturing showcase", "When tolerances matter down to the micron, our clients trust MTOUGH engineering.", "", "none", futureDate(2), "14:00", "Asia/Kolkata", "in-production", "Arjun M.", 78, 1, false, "", "", null, ""],
    ["MT-FB-002", "mtough", "MTOUGH Enterprises", "Facebook", "Packaging artwork production", "From concept to shelf: how MTOUGH packaging protects premium products worldwide.", "", "none", futureDate(5), "12:00", "Asia/Kolkata", "revision", "Riya K.", 72, 2, false, "", "", null, ""],
    ["EN-IG-001", "enkay", "Enkay Serviced Apartments", "Instagram", "Luxury suite tour", "Your home away from home in the heart of the city #EnkayLiving", "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=1080", "image", futureDate(-2), "18:00", "Asia/Kolkata", "published", "Priya S.", 94, 1, true, "ig_demo_1001", "https://instagram.com/p/demo-en-ig-001", new Date(Date.now() - 2 * 86400000).toISOString(), ""],
    ["EN-FB-002", "enkay", "Enkay Serviced Apartments", "Facebook", "Monsoon special offer", "Stay 3 nights, pay 2. Valid on all premium suites this month.", "", "none", futureDate(3), "16:00", "Asia/Kolkata", "client-approval", "Priya S.", 90, 1, false, "", "", null, ""],
    ["EN-IG-003", "enkay", "Enkay Serviced Apartments", "Instagram", "Local food guide", "The best-kept food secrets within walking distance of Enkay properties", "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1080", "image", futureDate(7), "19:00", "Asia/Kolkata", "draft", "Priya S.", 0, 1, false, "", "", null, ""],
    ["C04-IG-001", "c04", "Client 04", "Instagram", "New year collection launch", "New year, new look. Our latest collection is live — shop the link in bio.", "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1080", "image", futureDate(-3), "17:00", "Asia/Kolkata", "published", "Arjun M.", 85, 2, true, "ig_demo_1002", "https://instagram.com/p/demo-c04-ig-001", new Date(Date.now() - 3 * 86400000).toISOString(), ""],
    ["C04-FB-002", "c04", "Client 04", "Facebook", "Weekend flash sale announcement", "48-hour weekend special on bestsellers. Limited stock available.", "", "none", futureDate(-1), "11:00", "Asia/Kolkata", "failed", "Arjun M.", 87, 1, true, "", "", null, "Authentication token expired — reconnect Client 04 Facebook Page token"],
    ["CRM-YT-001", "crm", "CRM Masters", "YouTube", "Product demo shorts", "Watch how you can set up a complete sales pipeline in under 4 minutes.", "", "video", futureDate(4), "13:00", "Asia/Kolkata", "scheduled", "Priya S.", 91, 1, true, "", "", null, ""],
  ];

  const postDocs = [];
  const versionDocs = [];
  for (const p of seedPostsRaw) {
    postDocs.push({
      id: p[0],
      clientId: p[1],
      clientName: p[2],
      platform: p[3],
      topic: p[4],
      caption: p[5],
      mediaUrl: p[6],
      mediaType: p[7],
      scheduledDate: p[8],
      scheduledTime: p[9],
      scheduledAt: toUtcIso(p[8], p[9], p[10]),
      timezone: p[10],
      status: p[11],
      assignee: p[12],
      aiScore: p[13],
      version: p[14],
      versionLocked: p[15],
      platformPostId: p[16],
      postUrl: p[17],
      publishedAt: p[18],
      errorMessage: p[19],
    });
    versionDocs.push({
      postId: p[0],
      version: p[14],
      topic: p[4],
      caption: p[5],
      mediaUrl: p[6],
      changedBy: p[12],
      changeNote: "Initial seed version",
    });
  }
  await Post.insertMany(postDocs);
  await ContentVersion.insertMany(versionDocs);

  await PublishingLog.create({
    postId: "C04-FB-002",
    clientId: "c04",
    platform: "Facebook",
    mode: "live",
    status: "failed",
    errorMessage: "Authentication token expired — reconnect Client 04 Facebook Page token",
  });

  await TeamMember.insertMany([
    { name: "Priya Sharma", role: "Social Media Executive", avatar: "PS", clients: ["CRM Masters", "Enkay"], tasksCount: 12, email: "priya@bigleap.in" },
    { name: "Arjun Mehta", role: "Social Media Executive", avatar: "AM", clients: ["MTOUGH", "Client 04"], tasksCount: 9, email: "arjun@bigleap.in" },
    { name: "Riya Kapoor", role: "Designer", avatar: "RK", clients: ["All"], tasksCount: 18, email: "riya@bigleap.local" },
    { name: "Vikram Singh", role: "Project Manager", avatar: "VS", clients: ["All"], tasksCount: 6, email: "vikram@bigleap.local" },
    { name: "Neha Gupta", role: "Account Manager", avatar: "NG", clients: ["CRM", "MTOUGH", "Enkay"], tasksCount: 5, email: "neha@bigleap.local" },
    { name: "Rahul Verma", role: "Social Media Manager", avatar: "RV", clients: ["All"], tasksCount: 8, email: "rahul@bigleap.local" },
  ]);

  await Task.insertMany([
    { id: "T-001", title: "CRM Masters – LinkedIn creative review", client: "CRM Masters", clientId: "crm", assignee: "Priya S.", priority: "high", due: "Today", status: "in-progress" },
    { id: "T-002", title: "MTOUGH – Packaging artwork production", client: "MTOUGH", clientId: "mtough", assignee: "Riya K.", priority: "high", due: "Today", status: "in-progress" },
    { id: "T-003", title: "Enkay – Follow up on client approval", client: "Enkay", clientId: "enkay", assignee: "Priya S.", priority: "medium", due: "Today", status: "pending" },
    { id: "T-004", title: "Client 04 – Monthly calendar revision", client: "Client 04", clientId: "c04", assignee: "Arjun M.", priority: "high", due: "Tomorrow", status: "pending" },
    { id: "T-005", title: "CRM Masters – Monthly performance report", client: "CRM Masters", clientId: "crm", assignee: "Vikram S.", priority: "medium", due: "Dec 30", status: "pending" },
    { id: "T-006", title: "MTOUGH – AI image generation brief", client: "MTOUGH", clientId: "mtough", assignee: "AI", priority: "low", due: "Dec 27", status: "completed" },
    { id: "T-007", title: "Enkay – Reels storyboard approval", client: "Enkay", clientId: "enkay", assignee: "Rahul V.", priority: "medium", due: "Dec 28", status: "in-progress" },
    { id: "T-008", title: "Client 05 – Research & trends analysis", client: "Client 05", clientId: "c05", assignee: "Grok AI", priority: "low", due: "Dec 29", status: "pending" },
  ]);

  await Workflow.insertMany([
    { id: "WF-01", name: "Client onboarding", trigger: "New client added", status: "active", runs: 12, lastRun: "2 days ago" },
    { id: "WF-02", name: "Brand knowledge sync", trigger: "Brand docs updated", status: "active", runs: 34, lastRun: "4 hours ago" },
    { id: "WF-03", name: "Daily trend research", trigger: "Daily 06:00", status: "active", runs: 28, lastRun: "6 hours ago" },
    { id: "WF-04", name: "Competitor research", trigger: "Weekly Mon", status: "active", runs: 8, lastRun: "2 days ago" },
    { id: "WF-05", name: "Claude calendar gen", trigger: "Monthly / On-Demand", status: "active", runs: 8, lastRun: "10 days ago" },
    { id: "WF-06", name: "Caption & brief gen", trigger: "Calendar approved", status: "active", runs: 160, lastRun: "1 hour ago" },
    { id: "WF-07", name: "Claude quality review", trigger: "New content draft", status: "active", runs: 180, lastRun: "45 min ago" },
    { id: "WF-08", name: "ChatGPT image generation", trigger: "Brief ready", status: "active", runs: 140, lastRun: "2 hours ago" },
    { id: "WF-09", name: "Task creation", trigger: "Production required", status: "active", runs: 220, lastRun: "30 min ago" },
    { id: "WF-10", name: "Daily Cliq briefing", trigger: "Daily 09:30", status: "active", runs: 30, lastRun: "Today 09:30" },
    { id: "WF-11", name: "SMM approval", trigger: "Creative submitted", status: "active", runs: 85, lastRun: "3 hours ago" },
    { id: "WF-12", name: "Account manager approval", trigger: "First approval done", status: "active", runs: 70, lastRun: "5 hours ago" },
    { id: "WF-13", name: "Approval email notify", trigger: "Internal approval done", status: "active", runs: 18, lastRun: "Yesterday" },
    { id: "WF-14", name: "Client feedback processing", trigger: "Portal submission", status: "active", runs: 22, lastRun: "2 hours ago" },
    { id: "WF-15", name: "Approval reminders", trigger: "Deadline approaching", status: "active", runs: 15, lastRun: "3 hours ago" },
    { id: "WF-16", name: "Grok approval & schedule", trigger: "Final approval", status: "active", runs: 105, lastRun: "1 day ago" },
    { id: "WF-17", name: "Direct API auto-publishing", trigger: "Scheduled time (15s)", status: "active", runs: 112, lastRun: "30 min ago" },
    { id: "WF-18", name: "Analytics collection", trigger: "Daily 23:00", status: "active", runs: 30, lastRun: "Yesterday 23:00" },
    { id: "WF-19", name: "Growth recommendations", trigger: "Weekly Sun", status: "active", runs: 8, lastRun: "4 days ago" },
    { id: "WF-20", name: "Monthly reporting", trigger: "Monthly last day", status: "paused", runs: 2, lastRun: "30 days ago" },
    { id: "WF-21", name: "Error management", trigger: "Workflow failure", status: "active", runs: 6, lastRun: "2 days ago" },
    { id: "WF-22", name: "Dashboard updates", trigger: "Status change", status: "active", runs: 400, lastRun: "10 min ago" },
  ]);

  await Setting.insertMany([
    {
      key: "agency_config",
      valueEncrypted: encryptJson({
        agencyName: "Big Leap Digital",
        agencyOwner: "Vipul Sharma",
        timezone: "Asia/Kolkata",
        currency: "INR",
        autoRemind24h: true,
        escalate48h: true,
        autoRevise70to84: true,
        autoPublishLocked: true,
        neverAutoApprove: true,
        scoreProceedMin: 85,
        scoreReviseMin: 70,
        maxAutoRevisions: 2,
        flexBufferPercent: 15,
      }),
      isSecret: false,
    },
    {
      key: "api_keys",
      valueEncrypted: encryptJson({
        openaiApiKey: process.env.OPENAI_API_KEY || "",
        anthropicApiKey: process.env.ANTHROPIC_API_KEY || "",
        xaiGrokApiKey: process.env.XAI_API_KEY || "",
        whatsappToken: process.env.WHATSAPP_TOKEN || "",
        whatsappPhoneId: process.env.WHATSAPP_PHONE_ID || "",
        smtpHost: process.env.SMTP_HOST || "",
        smtpPort: process.env.SMTP_PORT || "587",
        smtpUser: process.env.SMTP_USER || "",
        smtpPass: process.env.SMTP_PASS || "",
        smtpFrom: process.env.SMTP_FROM || "",
      }),
      isSecret: true,
    },
  ]);
}

export async function seedUsersIfEmpty() {
  const cnt = await User.countDocuments();
  if (cnt > 0) {
    await User.updateMany(
      { role: "super_admin", name: "Vipul Sharma" },
      { $set: { name: "Super Admin" } }
    ).catch(() => {});
    return;
  }

  await User.insertMany([
    {
      name: "Super Admin",
      email: "superadmin@bigleap.in",
      passwordHash: hashPassword("Admin@123"),
      role: "super_admin",
      jobTitle: "Super Admin • Agency Owner",
      assignedClients: [],
      isActive: true,
    },
    {
      name: "Priya Sharma",
      email: "priya@bigleap.in",
      passwordHash: hashPassword("User@123"),
      role: "user",
      jobTitle: "Social Media Executive",
      assignedClients: ["crm", "enkay"],
      isActive: true,
    },
    {
      name: "Arjun Mehta",
      email: "arjun@bigleap.in",
      passwordHash: hashPassword("User@123"),
      role: "user",
      jobTitle: "Social Media Executive",
      assignedClients: ["mtough", "c04"],
      isActive: true,
    },
  ]);
}
