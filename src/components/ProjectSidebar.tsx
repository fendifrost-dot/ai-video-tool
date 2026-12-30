import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  FileText,
  Clapperboard,
  Film,
  Image as ImageIcon,
  Eye,
  Lock,
  Upload,
  Wand2,
  Video,
  Shirt,
  Navigation,
  SlidersHorizontal,
  ListVideo,
  LayoutGrid,
  Download,
  ClipboardCheck,
  Palette,
  Aperture,
  Replace,
  Repeat,
  BookOpen,
  Mic,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useProject } from "@/lib/queries/projects";
import { VariationSwitcher } from "@/components/VariationSwitcher";
import { useProjectRail } from "@/lib/projectRail";
import { useEngineeringMode } from "@/lib/ux/engineeringMode";
import { EngineeringModeToggle } from "@/components/ux/EngineeringModeToggle";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";

type NavItem = {
  to: string;
  label: string;
  icon: typeof FileText;
  key: string;
};

/**
 * The creative workflow — always visible: Setup → Treatment → Format Remake → Storyboard (Shots) → Timeline → Review → Color & grain → Export.
 * The storyboard is the production workspace; Timeline is the CapCut-style cut.
 */
export const primaryItems: readonly NavItem[] = [
  { to: "/projects/$id/setup", label: "Setup", icon: Upload, key: "setup" },
  { to: "/projects/$id/treatment", label: "Treatment", icon: FileText, key: "treatment" },
  { to: "/projects/$id/format-remake", label: "Format Remake", icon: Repeat, key: "format-remake" },
  { to: "/projects/$id/storyboard", label: "Shots", icon: LayoutGrid, key: "storyboard" },
  { to: "/projects/$id/editor", label: "Timeline", icon: Film, key: "editor" },
  { to: "/projects/$id/review", label: "Review", icon: Eye, key: "review" },
  { to: "/projects/$id/match", label: "Color & grain", icon: Palette, key: "match" },
  { to: "/projects/$id/export", label: "Export", icon: Download, key: "export" },
] as const;

/**
 * Engineering destinations — revealed in engineering mode (Lane G store). Nothing was removed when the workflow was
 * simplified: the library, the look-driven composer, the clip scorecards and the specialist studios all live here.
 */
export const advancedItems: readonly NavItem[] = [
  { to: "/projects/$id/assets", label: "Assets", icon: ImageIcon, key: "assets" },
  { to: "/projects/$id/video", label: "Produce Video", icon: Video, key: "video" },
  { to: "/projects/$id/shots", label: "Shot List", icon: Clapperboard, key: "shots" },
  {
    to: "/projects/$id/cover-flight",
    label: "Cover Flight",
    icon: Navigation,
    key: "cover-flight",
  },
  { to: "/projects/$id/hero-frame", label: "Hero Frame", icon: Shirt, key: "hero-frame" },
  { to: "/projects/$id/prompt", label: "Prompt Lab", icon: Wand2, key: "prompt" },
  { to: "/projects/$id/timeline", label: "Music Video Editor", icon: Film, key: "timeline" },
  { to: "/projects/$id/continuity", label: "Continuity", icon: Lock, key: "continuity" },
  { to: "/projects/$id/scorecards", label: "Clip Scorecards", icon: ClipboardCheck, key: "scorecards" },
  { to: "/projects/$id/style", label: "Style Learn", icon: Palette, key: "style" },
  { to: "/projects/$id/camera-moves", label: "Camera moves", icon: Aperture, key: "camera-moves" },
  { to: "/projects/$id/alter", label: "Alter", icon: Replace, key: "alter" },
  { to: "/projects/$id/voiceover", label: "Voiceover & FX", icon: Mic, key: "voiceover" },
  { to: "/projects/$id/runs", label: "Runs", icon: ListVideo, key: "runs" },
  { to: "/projects/$id/methods", label: "Approved methods", icon: BookOpen, key: "methods" },
] as const;

export function ProjectSidebar({ projectId }: { projectId: string }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const projectQuery = useProject(projectId);
  const { collapsed, setCollapsed } = useProjectRail();
  const { isEngineering } = useEngineeringMode();
  // Opening this list is not the Specialist tools switch. Those used to be the same flag, so expanding
  // Advanced turned the switch on by itself.
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const projectTitle =
    projectQuery.data?.title?.trim() ||
    (projectQuery.isLoading ? "Loading…" : `${projectId.slice(0, 8)}…`);

  const isActive = (item: NavItem) => pathname.startsWith(`/projects/${projectId}/${item.key}`);

  // Deep-link safety: reveal Advanced when on an advanced route even if mode is creative.
  const onAdvancedRoute = advancedItems.some(isActive);
  const showAdvanced = advancedOpen || isEngineering || onAdvancedRoute;

  const renderLink = (item: NavItem, layout: "rail" | "chip") => {
    const active = isActive(item);
    const Icon = item.icon;
    const step = primaryItems.findIndex((entry) => entry.key === item.key) + 1;
    if (layout === "chip") {
      return (
        <Link
          key={item.key}
          to={item.to}
          params={{ id: projectId }}
          aria-label={item.label}
          aria-current={active ? "step" : undefined}
          data-workflow-active={active ? "true" : undefined}
          className={cn(
            step ? "flex min-w-0 flex-col items-center gap-1 rounded-lg px-0.5 py-2 text-[10px] font-medium transition-colors" : "flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-all",
            active ? "glass-raised text-foreground" : "text-foreground/60",
          )}
        >
          {step ? <span className="workflow-step" aria-hidden="true">{step}</span> : <Icon className={cn("h-3.5 w-3.5", active && "text-primary")} />}
          {item.label}
        </Link>
      );
    }

    const link = (
      <Link
        key={item.key}
        to={item.to}
        params={{ id: projectId }}
        aria-label={item.label}
          aria-current={active ? "step" : undefined}
          data-workflow-active={active ? "true" : undefined}
        className={cn(
          "group flex items-center rounded-xl text-sm font-medium transition-all",
          collapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5",
          active
            ? "glass-raised text-foreground"
            : "text-foreground/60 hover:bg-white/5 hover:text-foreground",
        )}
      >
        {step ? <span className="workflow-step" aria-hidden="true">{step}</span> : (
          <Icon className={cn("h-4 w-4 shrink-0", active && "text-primary")} />
        )}
        {!collapsed && (
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate">{item.label}</span>
          </span>
        )}
      </Link>
    );

    if (!collapsed) return link;

    return (
      <Tooltip key={item.key}>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  };

  return (
    <>
      <aside
        className={cn(
          "relative z-10 hidden shrink-0 transition-[width] duration-200 md:block md:p-4 md:pr-0",
          collapsed ? "md:w-[4.5rem]" : "md:w-60",
        )}
      >
        <div className="glass-float sticky top-4 rounded-2xl p-3">
          <div
            className={cn(
              "flex items-start gap-1 pb-3",
              collapsed ? "flex-col items-center px-0 pt-1" : "px-3 pt-2",
            )}
          >
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-[0.2em] text-foreground/50">
                  Project
                </p>
                <p
                  className="mt-1 truncate font-display text-sm font-semibold text-foreground"
                  title={projectTitle}
                >
                  {projectTitle}
                </p>
                <VariationSwitcher projectId={projectId} />
              </div>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={cn("h-7 w-7 shrink-0 p-0", collapsed && "mt-1")}
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? "Expand project rail" : "Collapse project rail"}
              title={collapsed ? "Expand rail" : "Collapse rail"}
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </Button>
          </div>
          <TooltipProvider delayDuration={0}>
            <nav className="space-y-1">
              {primaryItems.map((item) => renderLink(item, "rail"))}

              <div className={cn("pt-2", !collapsed && "px-1")}>
                {collapsed ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-9 w-full justify-center p-0 text-foreground/60 hover:text-foreground"
                        onClick={() => setAdvancedOpen((open) => !open)}
                        aria-expanded={showAdvanced}
                        aria-label={isEngineering ? "Hide Advanced" : "Show Advanced"}
                      >
                        <SlidersHorizontal
                          className={cn("h-4 w-4", showAdvanced && "text-primary")}
                        />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      {isEngineering ? "Hide Advanced" : "Show Advanced"}
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen((open) => !open)}
                    aria-expanded={showAdvanced}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-foreground/45 transition-colors hover:text-foreground/70"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span className="flex-1 text-left">Advanced</span>
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 transition-transform",
                        showAdvanced && "rotate-180",
                      )}
                    />
                  </button>
                )}
              </div>

              {showAdvanced && advancedItems.map((item) => renderLink(item, "rail"))}
            </nav>
            <div className="mt-2 border-t border-white/5 pt-2">
              <EngineeringModeToggle collapsed={collapsed} />
            </div>
          </TooltipProvider>
        </div>
      </aside>

      <nav className="md:hidden relative z-20 px-4">
        <div className="glass rounded-2xl p-1.5">
          {/* Variation on its own row so Setup → Export (incl. Timeline) stay reachable on a phone. */}
          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-1.5">
            <div className="min-w-0 max-w-[38vw] shrink-0 sm:max-w-[16rem] md:max-w-none">
              <VariationSwitcher projectId={projectId} compact />
            </div>
            <button
              type="button"
              onClick={() => setAdvancedOpen((open) => !open)}
              aria-expanded={showAdvanced}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-all",
                showAdvanced ? "text-foreground" : "text-foreground/60",
              )}
            >
              <SlidersHorizontal className={cn("h-3.5 w-3.5", showAdvanced && "text-primary")} />
              Advanced
              <ChevronDown
                className={cn("h-3 w-3 transition-transform", showAdvanced && "rotate-180")}
              />
            </button>
            <div className="ml-auto shrink-0 pl-1">
              <EngineeringModeToggle collapsed />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-0.5 pt-1 sm:grid-cols-8" data-testid="mobile-workflow-steps">
            {primaryItems.map((item) => renderLink(item, "chip"))}
          </div>
          {showAdvanced && (
            <div className="mt-1 flex gap-1 overflow-x-auto border-t border-border/60 pt-1">
              {advancedItems.map((item) => renderLink(item, "chip"))}
            </div>
          )}
        </div>
      </nav>
    </>
  );
}
