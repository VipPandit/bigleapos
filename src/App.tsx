import { useEffect, useState } from "react";
import { Sidebar, PageKey } from "./components/Sidebar";
import { Header } from "./components/Header";
import { LoginPortal } from "./pages/LoginPages";
import { Dashboard } from "./pages/Dashboard";
import { Clients } from "./pages/Clients";
import { CalendarPage } from "./pages/Calendar";
import { ReelPlanner } from "./pages/ReelPlanner";
import { MediaLibrary } from "./pages/MediaLibrary";
import { Pipeline } from "./pages/Pipeline";
import { Approvals } from "./pages/Approvals";
import { Publishing } from "./pages/Publishing";
import { AIAgents } from "./pages/AIAgents";
import { Tasks } from "./pages/Tasks";
import { Cliq } from "./pages/Cliq";
import { Analytics } from "./pages/Analytics";
import { Automations } from "./pages/Automations";
import { Calculator } from "./pages/Calculator";
import { UsersPage } from "./pages/Users";
import { Settings } from "./pages/Settings";
import { ProjectManagement } from "./pages/ProjectManagement";
import { ImageLightbox } from "./components/ImageLightbox";
import { AiProgressTracker } from "./components/AiProgressTracker";
import { ChatProvider } from "./context/ChatContext";
import { EmbeddedTeamChat, TeamChatWidget } from "./components/TeamChatWidget";
import { api, getAuthToken, setAuthToken } from "./lib/api";

const PAGE_META: Record<PageKey, { title: string; subtitle: string }> = {
  dashboard: { title: "Dashboard", subtitle: "Total posts, scheduled queues, pending reviews and performance" },
  clients: { title: "Brands & Projects", subtitle: "Manage brands, logos, websites, guidelines & project workspaces" },
  calendar: { title: "Content Calendar", subtitle: "Monthly & weekly planning + direct sheet upload" },
  reels: { title: "Reel Planner", subtitle: "AI reel ideas, hooks, scripts, scene suggestions & voiceovers" },
  media: { title: "Media Library", subtitle: "Central gallery for images, videos, logos & AI creatives" },
  pipeline: { title: "Content Pipeline", subtitle: "Kanban view across all stages" },
  approvals: { title: "Approvals", subtitle: "Internal reviews and client sign-offs" },
  publishing: { title: "Publishing", subtitle: "Multi-platform publishing engine" },
  "ai-agents": { title: "AI Agents", subtitle: "Grok, ChatGPT and Claude at work" },
  tasks: { title: "Tasks", subtitle: "Assigned tasks and deadlines" },
  "team-chat": { title: "Team & Project Chat", subtitle: "Project channels, direct messages, image/video/file sharing & Chrome alerts" },
  cliq: { title: "Cliq Command Centre", subtitle: "Talk to the Big Leap Social Bot" },
  analytics: { title: "Analytics & Growth", subtitle: "Performance and AI recommendations" },
  automations: { title: "API Automations", subtitle: "Node.js API scheduler and direct social workflows" },
  calculator: { title: "ROI Calculator", subtitle: "Estimate productivity savings" },
  users: { title: "Users & Access", subtitle: "Create users and assign projects" },
  settings: { title: "Settings", subtitle: "Agency configuration, integrations and team" },
};

function isPmRoute(pathname: string): boolean {
  const clean = pathname.toLowerCase().replace(/\/+$/, "");
  return clean === "/projectmanagament" || clean === "/projectmanagement" || clean === "/project-management";
}

function getInitialLoginMode(): "admin" | "user" {
  const path = window.location.pathname.toLowerCase();
  if (path.includes("admin")) return "admin";
  return "user";
}

export default function App() {
  const [page, setPage] = useState<PageKey>("dashboard");
  const [pmMode, setPmMode] = useState<boolean>(() => isPmRoute(window.location.pathname));
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [user, setUser] = useState<any | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loginMode, setLoginMode] = useState<"admin" | "user">(getInitialLoginMode);

  useEffect(() => {
    const onPopState = () => {
      setPmMode(isPmRoute(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function openProjectManagement() {
    window.history.pushState(null, "", "/projectmanagament");
    setPmMode(true);
    setMobileMenuOpen(false);
  }

  function backToSocialApp() {
    window.history.pushState(null, "", "/");
    setPmMode(false);
    setPage("dashboard");
  }

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setCheckingAuth(false);
    } else {
      api
        .getMe()
        .then((res) => setUser(res.user))
        .catch(() => {
          setAuthToken("");
          setUser(null);
        })
        .finally(() => setCheckingAuth(false));
    }

    const onUnauthorized = () => {
      setUser(null);
      setPage("dashboard");
    };
    const onUserUpdated = (ev: Event) => {
      const next = (ev as CustomEvent)?.detail;
      if (next?.id) setUser(next);
    };
    const onWorkspaceUserChange = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.entity === "users" && getAuthToken()) {
        api.getMe().then((res) => {
          if (res?.user) setUser(res.user);
        }).catch(() => {});
      }
    };
    window.addEventListener("bigleap:unauthorized", onUnauthorized);
    window.addEventListener("bigleap:user-updated", onUserUpdated);
    window.addEventListener("bigleap:workspace-updated", onWorkspaceUserChange);
    return () => {
      window.removeEventListener("bigleap:unauthorized", onUnauthorized);
      window.removeEventListener("bigleap:user-updated", onUserUpdated);
      window.removeEventListener("bigleap:workspace-updated", onWorkspaceUserChange);
    };
  }, []);

  function switchLoginMode(next: "admin" | "user") {
    setLoginMode(next);
    const targetPath = next === "admin" ? "/admin/login" : "/login";
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, "", targetPath);
    }
  }

  async function handleLogout() {
    const wasAdmin = user?.role === "super_admin" || user?.role === "admin";
    try {
      await api.logout();
    } catch {
      // ignore network error on logout
    }
    setAuthToken("");
    setUser(null);
    setPmMode(false);
    setSelectedProjectId(null);
    setPage("dashboard");
    switchLoginMode(wasAdmin ? "admin" : "user");
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#f6f8fc] flex flex-col items-center justify-center gap-3 p-6">
        <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 animate-pulse">
          <span className="text-white font-black text-lg">B</span>
        </div>
        <div className="text-sm font-semibold text-slate-700 tracking-tight">Big Leap OS</div>
        <div className="text-xs text-slate-400">Preparing your workspace...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPortal
        mode={loginMode}
        onSwitchMode={switchLoginMode}
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          setPage("dashboard");
          if (isPmRoute(window.location.pathname)) {
            setPmMode(true);
          } else if (window.location.pathname.includes("login")) {
            window.history.replaceState(null, "", "/");
          }
        }}
      />
    );
  }

  if (pmMode) {
    return (
      <ChatProvider user={user} onOpenPmTasks={openProjectManagement}>
        <ProjectManagement user={user} onBackToSocialApp={backToSocialApp} onLogout={handleLogout} />
        <TeamChatWidget />
        <ImageLightbox />
        <AiProgressTracker />
      </ChatProvider>
    );
  }

  const isAdmin = user.role === "super_admin" || user.role === "admin";
  const adminOnlyPages: PageKey[] = ["users", "ai-agents", "automations", "calculator", "settings"];
  const activePage = !isAdmin && adminOnlyPages.includes(page) ? "dashboard" : page;
  const meta = PAGE_META[activePage];

  return (
    <ChatProvider user={user} onOpenPmTasks={openProjectManagement}>
      <div className="flex min-h-screen bg-[#f6f8fc] text-slate-900">
        <Sidebar
          current={activePage}
          onNavigate={setPage}
          onOpenProjectManagement={openProjectManagement}
          user={user}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />
        <div className="flex-1 flex flex-col min-w-0">
          <Header
            title={meta.title}
            subtitle={meta.subtitle}
            user={user}
            onLogout={handleLogout}
            onOpenProjectManagement={openProjectManagement}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onNavigate={setPage}
          />
          <main key={activePage} className="flex-1 min-w-0 animate-ui-in">
            {activePage === "dashboard" && (
              <Dashboard
                user={user}
                onOpenProject={(clientId) => {
                  setSelectedProjectId(clientId);
                  setPage("clients");
                }}
                onGoToProjects={() => setPage("clients")}
                onOpenProjectManagement={openProjectManagement}
                onOpenSettings={() => setPage("settings")}
              />
            )}
            {activePage === "clients" && (
              <Clients
                user={user}
                initialProjectId={selectedProjectId}
                onProjectChange={setSelectedProjectId}
              />
            )}
            {activePage === "calendar" && <CalendarPage />}
            {activePage === "reels" && <ReelPlanner onOpenCalendar={() => setPage("calendar")} />}
            {activePage === "media" && <MediaLibrary />}
            {activePage === "pipeline" && <Pipeline />}
            {activePage === "approvals" && <Approvals />}
            {activePage === "publishing" && <Publishing user={user} />}
            {activePage === "ai-agents" && <AIAgents />}
            {activePage === "tasks" && <Tasks user={user} />}
            {activePage === "team-chat" && (
              <div className="p-4 md:p-6">
                <EmbeddedTeamChat />
              </div>
            )}
            {activePage === "cliq" && <Cliq />}
            {activePage === "analytics" && <Analytics />}
            {activePage === "automations" && <Automations />}
            {activePage === "calculator" && <Calculator />}
            {activePage === "users" && <UsersPage currentUser={user} />}
            {activePage === "settings" && <Settings />}
          </main>
        </div>
        <TeamChatWidget />
        <ImageLightbox />
        <AiProgressTracker />
      </div>
    </ChatProvider>
  );
}
