export const agencyStats = {
  activeClients: 8,
  contentThisMonth: 160,
  published: 112,
  pendingClientApprovals: 18,
  inProduction: 22,
  approvedScheduled: 8,
  overdueTasks: 2,
  tasksToday: 8,
  scheduledToday: 6,
};

export type Client = {
  id: string;
  name: string;
  logo: string;
  industry: string;
  platforms: string[];
  progress: number;
  postsThisMonth: number;
  status: "on-track" | "attention" | "at-risk";
  pilot?: boolean;
  color: string;
};

export const clients: Client[] = [
  { id: "crm", name: "CRM Masters", logo: "CM", industry: "B2B SaaS", platforms: ["LinkedIn", "X", "YouTube"], progress: 85, postsThisMonth: 24, status: "on-track", pilot: true, color: "#2563eb" },
  { id: "mtough", name: "MTOUGH Enterprises", logo: "MT", industry: "Manufacturing", platforms: ["LinkedIn", "Facebook", "YouTube"], progress: 75, postsThisMonth: 20, status: "on-track", pilot: true, color: "#7c3aed" },
  { id: "enkay", name: "Enkay Serviced Apartments", logo: "EN", industry: "Hospitality", platforms: ["Instagram", "Facebook", "Google Business"], progress: 90, postsThisMonth: 22, status: "on-track", pilot: true, color: "#0d9488" },
  { id: "c04", name: "Client 04", logo: "04", industry: "E-commerce", platforms: ["Instagram", "Facebook", "X"], progress: 55, postsThisMonth: 18, status: "at-risk", color: "#dc2626" },
  { id: "c05", name: "Client 05", logo: "05", industry: "Education", platforms: ["LinkedIn", "Instagram", "YouTube"], progress: 65, postsThisMonth: 20, status: "attention", color: "#d97706" },
  { id: "c06", name: "Client 06", logo: "06", industry: "Healthcare", platforms: ["LinkedIn", "Facebook", "Instagram"], progress: 70, postsThisMonth: 18, status: "attention", color: "#0891b2" },
  { id: "c07", name: "Client 07", logo: "07", industry: "Finance", platforms: ["LinkedIn", "X", "YouTube"], progress: 60, postsThisMonth: 20, status: "at-risk", color: "#475569" },
  { id: "c08", name: "Client 08", logo: "08", industry: "Real Estate", platforms: ["Instagram", "Facebook", "Google Business"], progress: 60, postsThisMonth: 18, status: "attention", color: "#c13584" },
];

export type Post = {
  id: string;
  clientId: string;
  clientName: string;
  platform: string;
  topic: string;
  caption: string;
  scheduledDate: string;
  status: "draft" | "ai-review" | "internal-approval" | "client-approval" | "scheduled" | "published" | "revision" | "in-production";
  assignee: string;
  aiScore: number;
  version: number;
};

export const posts: Post[] = [
  { id: "CRM-LI-001", clientId: "crm", clientName: "CRM Masters", platform: "LinkedIn", topic: "CRM automation for growing businesses", caption: "Growing businesses lose 23% of revenue to disconnected sales tools. Here's how to fix it...", scheduledDate: "2026-01-05", status: "client-approval", assignee: "Priya S.", aiScore: 92, version: 1 },
  { id: "CRM-LI-002", clientId: "crm", clientName: "CRM Masters", platform: "LinkedIn", topic: "Customer success story: 40% faster deals", caption: "From spreadsheet chaos to 40% faster deal cycles — a case study in smart CRM adoption.", scheduledDate: "2026-01-07", status: "scheduled", assignee: "Priya S.", aiScore: 88, version: 2 },
  { id: "CRM-X-003", clientId: "crm", clientName: "CRM Masters", platform: "X", topic: "5 CRM mistakes killing your pipeline", caption: "Thread: The 5 silent CRM mistakes that are slowly killing your sales pipeline 🧵", scheduledDate: "2026-01-09", status: "internal-approval", assignee: "Arjun M.", aiScore: 86, version: 1 },
  { id: "MT-LI-001", clientId: "mtough", clientName: "MTOUGH Enterprises", platform: "LinkedIn", topic: "Precision manufacturing showcase", caption: "When tolerances matter down to the micron, our clients trust MTOUGH engineering.", scheduledDate: "2026-01-06", status: "in-production", assignee: "Designer", aiScore: 78, version: 1 },
  { id: "MT-FB-002", clientId: "mtough", clientName: "MTOUGH Enterprises", platform: "Facebook", topic: "Packaging artwork production", caption: "From concept to shelf: how MTOUGH packaging protects premium products worldwide.", scheduledDate: "2026-01-08", status: "revision", assignee: "Riya K.", aiScore: 72, version: 2 },
  { id: "EN-IG-001", clientId: "enkay", clientName: "Enkay Serviced Apartments", platform: "Instagram", topic: "Luxury suite tour", caption: "Your home away from home in the heart of the city ✨ #EnkayLiving", scheduledDate: "2026-01-04", status: "published", assignee: "Priya S.", aiScore: 94, version: 1 },
  { id: "EN-FB-002", clientId: "enkay", clientName: "Enkay Serviced Apartments", platform: "Facebook", topic: "Monsoon special offer", caption: "Monsoon getaway? Stay 3 nights, pay 2. Valid on all premium suites this month.", scheduledDate: "2026-01-10", status: "client-approval", assignee: "Arjun M.", aiScore: 90, version: 1 },
  { id: "CRM-LI-004", clientId: "crm", clientName: "CRM Masters", platform: "LinkedIn", topic: "Educational carousel: ROI of CRM", caption: "Swipe through to calculate exactly how much revenue you're leaving on the table →", scheduledDate: "2026-01-12", status: "ai-review", assignee: "AI", aiScore: 81, version: 1 },
  { id: "EN-IG-003", clientId: "enkay", clientName: "Enkay Serviced Apartments", platform: "Instagram", topic: "Local food guide", caption: "The best-kept food secrets within walking distance of Enkay properties 🍜", scheduledDate: "2026-01-15", status: "draft", assignee: "Priya S.", aiScore: 0, version: 1 },
  { id: "C04-IG-001", clientId: "c04", clientName: "Client 04", platform: "Instagram", topic: "New year collection launch", caption: "New year, new look. Our January collection is live — shop the link in bio.", scheduledDate: "2026-01-03", status: "published", assignee: "Riya K.", aiScore: 85, version: 2 },
  { id: "MT-YT-001", clientId: "mtough", clientName: "MTOUGH Enterprises", platform: "YouTube", topic: "Factory tour video", caption: "Take a 3-minute walk through India's most precise manufacturing facility.", scheduledDate: "2026-01-20", status: "draft", assignee: "Designer", aiScore: 0, version: 1 },
  { id: "CRM-YT-001", clientId: "crm", clientName: "CRM Masters", platform: "YouTube", topic: "Product demo shorts", caption: "Watch how you can set up a complete sales pipeline in under 4 minutes.", scheduledDate: "2026-01-18", status: "scheduled", assignee: "Arjun M.", aiScore: 91, version: 1 },
];

export const platforms = [
  { name: "LinkedIn", color: "#0a66c2", icon: "linkedin", description: "Company pages & B2B leadership" },
  { name: "LinkedIn Personal", color: "#004182", icon: "linkedin", description: "Founder & executive personal profiles" },
  { name: "Instagram", color: "#c13584", icon: "instagram", description: "Visuals, carousels & reels" },
  { name: "Facebook", color: "#1877f2", icon: "facebook", description: "Brand pages & community" },
  { name: "X", color: "#64748b", icon: "x", description: "Threads & real-time updates" },
  { name: "YouTube", color: "#dc2626", icon: "youtube", description: "Videos & Shorts" },
  { name: "Threads", color: "#171717", icon: "at-sign", description: "Conversational short-form text" },
  { name: "Google Business", color: "#16a34a", icon: "map-pin", description: "Local Business Profile posts" },
];

export const teamMembers = [
  { id: 1, name: "Priya Sharma", role: "Social Media Executive", avatar: "PS", clients: ["CRM Masters", "Enkay"], tasks: 12 },
  { id: 2, name: "Arjun Mehta", role: "Social Media Executive", avatar: "AM", clients: ["MTOUGH", "Client 04"], tasks: 9 },
  { id: 3, name: "Riya Kapoor", role: "Designer", avatar: "RK", clients: ["All"], tasks: 18 },
  { id: 4, name: "Vikram Singh", role: "Project Manager", avatar: "VS", clients: ["All"], tasks: 6 },
  { id: 5, name: "Neha Gupta", role: "Account Manager", avatar: "NG", clients: ["CRM", "MTOUGH", "Enkay"], tasks: 5 },
  { id: 6, name: "Rahul Verma", role: "Social Media Manager", avatar: "RV", clients: ["All"], tasks: 8 },
];

export const tasks = [
  { id: "T-001", title: "CRM Masters – LinkedIn creative review", client: "CRM Masters", assignee: "Priya S.", priority: "high", due: "Today", status: "in-progress" },
  { id: "T-002", title: "MTOUGH – Packaging artwork production", client: "MTOUGH", assignee: "Riya K.", priority: "high", due: "Today", status: "in-progress" },
  { id: "T-003", title: "Enkay – Follow up on client approval", client: "Enkay", assignee: "Vikram S.", priority: "medium", due: "Today", status: "pending" },
  { id: "T-004", title: "Client 04 – January calendar revision", client: "Client 04", assignee: "Arjun M.", priority: "high", due: "Tomorrow", status: "pending" },
  { id: "T-005", title: "CRM Masters – Monthly performance report", client: "CRM Masters", assignee: "Vikram S.", priority: "medium", due: "Dec 30", status: "pending" },
  { id: "T-006", title: "MTOUGH – AI image generation brief", client: "MTOUGH", assignee: "AI", priority: "low", due: "Dec 27", status: "completed" },
  { id: "T-007", title: "Enkay – Reels storyboard approval", client: "Enkay", assignee: "Rahul V.", priority: "medium", due: "Dec 28", status: "in-progress" },
  { id: "T-008", title: "Client 05 – Research & trends analysis", client: "Client 05", assignee: "Grok AI", priority: "low", due: "Dec 29", status: "pending" },
];

export const aiAgents = [
  { id: "grok", name: "Grok", role: "Research Intelligence", color: "#0891b2", jobsThisMonth: 48, avgLatency: "2.4s", status: "active", description: "Trends, news, competitor research, industry monitoring" },
  { id: "chatgpt", name: "ChatGPT", role: "Content Creator", color: "#2563eb", jobsThisMonth: 320, avgLatency: "3.1s", status: "active", description: "Calendars, captions, briefs, creative ideas, image generation" },
  { id: "claude", name: "Claude", role: "AI Reviewer", color: "#d97706", jobsThisMonth: 280, avgLatency: "2.8s", status: "active", description: "Content quality, brand consistency, strategic review, fact-checking" },
];

export const automationLevels = [
  { task: "Task creation & assignments", value: 95 },
  { task: "Reminders and follow-ups", value: 95 },
  { task: "Content calendar generation", value: 90 },
  { task: "Captions and hashtags", value: 90 },
  { task: "Reporting", value: 90 },
  { task: "Research & competitor analysis", value: 85 },
  { task: "Publishing", value: 85 },
  { task: "Creative brief generation", value: 85 },
  { task: "AI artwork production", value: 65 },
  { task: "Final design production", value: 50 },
  { task: "Strategic decision-making", value: 40 },
];

export const workflows = [
  { id: "WF-01", name: "Client onboarding", trigger: "New client added", status: "active", runs: 12, lastRun: "2 days ago" },
  { id: "WF-02", name: "Brand knowledge sync", trigger: "Brand docs updated", status: "active", runs: 34, lastRun: "4 hours ago" },
  { id: "WF-03", name: "Daily trend research", trigger: "Daily 06:00", status: "active", runs: 28, lastRun: "6 hours ago" },
  { id: "WF-04", name: "Competitor research", trigger: "Weekly Mon", status: "active", runs: 8, lastRun: "2 days ago" },
  { id: "WF-05", name: "Monthly calendar gen", trigger: "Monthly 17th", status: "active", runs: 8, lastRun: "10 days ago" },
  { id: "WF-06", name: "Caption & brief gen", trigger: "Calendar approved", status: "active", runs: 160, lastRun: "1 hour ago" },
  { id: "WF-07", name: "Claude quality review", trigger: "New content draft", status: "active", runs: 180, lastRun: "45 min ago" },
  { id: "WF-08", name: "AI image generation", trigger: "Brief ready", status: "active", runs: 140, lastRun: "2 hours ago" },
  { id: "WF-09", name: "Zoho task creation", trigger: "Production required", status: "active", runs: 220, lastRun: "30 min ago" },
  { id: "WF-10", name: "Daily Cliq briefing", trigger: "Daily 09:30", status: "active", runs: 30, lastRun: "Today 09:30" },
  { id: "WF-11", name: "SMM approval", trigger: "Creative submitted", status: "active", runs: 85, lastRun: "3 hours ago" },
  { id: "WF-12", name: "Account manager approval", trigger: "First approval done", status: "active", runs: 70, lastRun: "5 hours ago" },
  { id: "WF-13", name: "Client approval notify", trigger: "Internal approval done", status: "active", runs: 18, lastRun: "Yesterday" },
  { id: "WF-14", name: "Client feedback processing", trigger: "Portal submission", status: "active", runs: 22, lastRun: "2 hours ago" },
  { id: "WF-15", name: "Approval reminders", trigger: "Deadline approaching", status: "active", runs: 15, lastRun: "3 hours ago" },
  { id: "WF-16", name: "Social media scheduling", trigger: "Final approval", status: "active", runs: 105, lastRun: "1 day ago" },
  { id: "WF-17", name: "Publishing verification", trigger: "Scheduled time", status: "active", runs: 112, lastRun: "30 min ago" },
  { id: "WF-18", name: "Analytics collection", trigger: "Daily 23:00", status: "active", runs: 30, lastRun: "Yesterday 23:00" },
  { id: "WF-19", name: "Growth recommendations", trigger: "Weekly Sun", status: "active", runs: 8, lastRun: "4 days ago" },
  { id: "WF-20", name: "Monthly reporting", trigger: "Monthly last day", status: "paused", runs: 2, lastRun: "30 days ago" },
  { id: "WF-21", name: "Error management", trigger: "Workflow failure", status: "active", runs: 6, lastRun: "2 days ago" },
  { id: "WF-22", name: "Dashboard updates", trigger: "Status change", status: "active", runs: 400, lastRun: "10 min ago" },
];

export const morningBrief = {
  date: new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }),
  greeting: "Good morning, team!",
  tasksToday: 8,
  pendingApprovals: 4,
  scheduledPosts: 6,
  overdueTasks: 2,
  priorities: [
    "CRM Masters – LinkedIn creative review",
    "MTOUGH – Packaging artwork production",
    "Enkay – Follow up on client approval",
  ],
};

export const botCommands = [
  { cmd: "/today", desc: "Today's tasks and deadlines" },
  { cmd: "/pending", desc: "Pending approvals" },
  { cmd: "/client CRM", desc: "Client-specific project status" },
  { cmd: "/calendar CRM", desc: "Upcoming content calendar" },
  { cmd: "/generate CRM", desc: "Generate content draft" },
  { cmd: "/trends CRM", desc: "Latest relevant research" },
  { cmd: "/report CRM", desc: "Client performance summary" },
  { cmd: "/overdue", desc: "Overdue tasks across clients" },
  { cmd: "/publishing", desc: "Scheduled and failed posts" },
  { cmd: "/pause CRM", desc: "Emergency publishing pause" },
];

export const growthRecommendations = {
  client: "CRM Masters",
  pillars: [
    { name: "CRM automation", value: 88 },
    { name: "Educational carousels", value: 76 },
    { name: "Customer success stories", value: 65 },
    { name: "Product promotions", value: 42 },
    { name: "Generic industry updates", value: 26 },
  ],
  recommendations: [
    "Increase educational CRM automation content",
    "Reduce generic product promotional posts",
    "Test problem-oriented hooks in captions",
    "Create region-specific content for North America, Gurugram and Mumbai",
  ],
};

export const monthlySchedule = [
  { day: "15th", title: "Performance analysis", desc: "Collect month-to-date data, identify successful topics and formats", color: "#0d9488" },
  { day: "16th", title: "Research automation", desc: "Grok researches trends, competitors, next month's opportunities", color: "#0891b2" },
  { day: "17th", title: "Calendar generation", desc: "ChatGPT creates next month's content calendar for every client", color: "#2563eb" },
  { day: "18th", title: "AI review", desc: "Claude reviews strategy, content mix, brand fit, duplication", color: "#d97706" },
  { day: "19–20th", title: "Internal calendar approval", desc: "SMM and account manager review the proposed strategy", color: "#7c3aed" },
  { day: "21–25th", title: "Content production", desc: "Automated briefs & captions; designers complete artwork", color: "#64748b" },
  { day: "26–28th", title: "Final client approvals", desc: "Content batches sent through WhatsApp and email", color: "#16a34a" },
  { day: "29–Month end", title: "Scheduling", desc: "Approved content auto-queued for the following month", color: "#0d9488" },
];

export const budget = [
  { item: "Node.js API server & scheduler hosting", min: 500, max: 2000 },
  { item: "OpenAI text API", min: 1000, max: 4000 },
  { item: "OpenAI image generation API", min: 2000, max: 8000 },
  { item: "Grok research API", min: 1000, max: 5000 },
  { item: "Claude review API", min: 1000, max: 4000 },
  { item: "Database & client file storage", min: 500, max: 2000 },
  { item: "Direct Social Platform APIs (Meta, LI, X, YT, GBP)", min: 0, max: 2000 },
  { item: "WhatsApp Business integration", min: 500, max: 3000 },
];

export const clientBrainFolders = [
  "01 Brand Guidelines",
  "02 Products and Services",
  "03 ICP and Competitors",
  "04 Content Strategy",
  "05 Monthly Calendars",
  "06 Creative Assets",
  "07 Approved Content",
  "08 Performance Reports",
  "09 AI Instructions",
];

export const implementationPhases = [
  { phase: "Foundation", timeline: "Days 1–10", deliverables: "Node.js API engine, MongoDB database, encrypted credentials, client brain files", color: "#64748b" },
  { phase: "AI content engine", timeline: "Days 8–21", deliverables: "Grok research, ChatGPT content generation, Claude review", color: "#2563eb" },
  { phase: "Operations & tasks", timeline: "Days 15–28", deliverables: "Task automation, Cliq bot, team instructions", color: "#7c3aed" },
  { phase: "Approval engine", timeline: "Days 22–35", deliverables: "Internal approvals, client portal, WhatsApp & email", color: "#d97706" },
  { phase: "Direct API Publishing", timeline: "Days 29–42", deliverables: "Direct Social Platform APIs (LinkedIn, Meta, X, YouTube, GBP) & auto-scheduler", color: "#0d9488" },
  { phase: "Growth & reports", timeline: "Days 36–49", deliverables: "Analytics, recommendations and reporting", color: "#16a34a" },
  { phase: "Rollout & testing", timeline: "Days 43–60", deliverables: "Testing, team training, remaining client onboarding", color: "#475569" },
];

// Approval rules
export const approvalRules = [
  { action: "Client approves", response: "Lock version, queue for publishing" },
  { action: "Requests changes", response: "Create revision task in Zoho Projects" },
  { action: "Approves selected posts", response: "Schedule only approved posts" },
  { action: "No response after 24h", response: "Send reminder" },
  { action: "No response after 48h", response: "Notify account manager" },
  { action: "Deadline missed", response: "Escalate to project manager" },
  { action: "Changes approved content", response: "Invalidate approval, restart review" },
];
