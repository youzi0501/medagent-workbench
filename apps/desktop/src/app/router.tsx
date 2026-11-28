import { createBrowserRouter, createHashRouter, Navigate, type RouteObject } from "react-router-dom";
import { IN_VSCODE } from "@/features/medical/vscode";
import { AppShell } from "./layout/AppShell";
import { SessionPage } from "./routes/SessionPage";
import { LiveSessionPage } from "./routes/LiveSessionPage";
import { SkillsPage } from "./routes/SkillsPage";
import { NotebooksPage } from "./routes/NotebooksPage";
import { FilesPage } from "./routes/FilesPage";
import { RunsPage } from "./routes/RunsPage";
import { ProjectsPage } from "./routes/ProjectsPage";
import { HistoryPage } from "./routes/HistoryPage";
import { SettingsPage } from "./routes/SettingsPage";
import { NotFound } from "./routes/NotFound";
import { ImagingPage } from "./routes/ImagingPage";
import { ReportsPage } from "./routes/ReportsPage";
import { WorkflowPage } from "./routes/WorkflowPage";
import { DashboardPage } from "./routes/DashboardPage";
import { ConsultPage } from "./routes/ConsultPage";
import { KnowledgePage } from "./routes/KnowledgePage";

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <AppShell />,
    children: [
      // 医学工作台主页：默认落在工作台总览，会话仍是通用智能体入口。
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: "dashboard", element: <DashboardPage /> },
      { path: "imaging", element: <ImagingPage /> },
      { path: "reports", element: <ReportsPage /> },
      { path: "consult", element: <ConsultPage /> },
      { path: "workflow", element: <WorkflowPage /> },
      { path: "knowledge", element: <KnowledgePage /> },
      { path: "live", element: <LiveSessionPage /> },
      { path: "live/:sessionId", element: <LiveSessionPage /> },
      { path: "example/:sessionId", element: <SessionPage /> },
      { path: "skills", element: <SkillsPage /> },
      { path: "notebooks", element: <NotebooksPage /> },
      { path: "files", element: <FilesPage /> },
      { path: "runs", element: <RunsPage /> },
      { path: "projects", element: <ProjectsPage /> },
      { path: "history", element: <HistoryPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "settings/:section", element: <SettingsPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
];

// VS Code webview 没有可路由的路径（origin 是虚拟资源域），改用 hash 路由；
// 浏览器演示保持 history 路由不变。
export const router = IN_VSCODE ? createHashRouter(routes) : createBrowserRouter(routes);
