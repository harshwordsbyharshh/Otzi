import React from "react";
import { SelectedProject } from "@/types/homepage";
import { ProjectCard } from "@/components/portfolio/ProjectCard";
import { HairlineDivider } from "@/components/ui/HairlineDivider";
import { Button } from "@/components/ui/Button";

interface ProjectGridProps {
  projects: SelectedProject[];
  emptyHeading: string;
  emptyDescription: string;
  emptyCtaLabel: string;
  showOverflowRows?: boolean;
}

export function ProjectGrid({
  projects,
  emptyHeading,
  emptyDescription,
  emptyCtaLabel,
  showOverflowRows = false,
}: ProjectGridProps) {
  if (projects.length === 0) {
    return (
      <div className="border border-[#262626] p-12 md:p-16 bg-surface-container-low text-center flex flex-col items-center justify-center gap-3">
        <div className="font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold">
          {emptyHeading}
        </div>
        <p className="font-body-md text-paper-dim m-0 max-w-xl leading-relaxed">
          {emptyDescription}
        </p>
        <div className="pt-4">
          <Button variant="accent" href="/contact">
            {emptyCtaLabel}
          </Button>
        </div>
      </div>
    );
  }

  if (projects.length === 1) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5">
          <ProjectCard project={projects[0]} basePath="work" priority />
        </div>
      </div>
    );
  }

  if (projects.length === 2) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        <ProjectCard project={projects[0]} basePath="work" priority />
        <ProjectCard project={projects[1]} basePath="work" />
      </div>
    );
  }

  if (projects.length === 3) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5">
          <ProjectCard project={projects[0]} basePath="work" priority />
        </div>
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-8">
          <ProjectCard project={projects[1]} basePath="work" />
          <ProjectCard project={projects[2]} basePath="work" />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* 9:16 Vertical Reel Frame (Col 1-5) */}
        <div className="lg:col-span-5">
          <ProjectCard project={projects[0]} basePath="work" priority />
        </div>

        {/* Right Cluster (Col 6-12) */}
        <div className="lg:col-span-7 flex flex-col gap-8">
          {/* Row of 4:5 Carousel and 1:1 Square Frame */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
            <ProjectCard project={projects[1]} basePath="work" />
            <ProjectCard project={projects[2]} basePath="work" />
          </div>

          {/* 16:9 Widescreen Cut Frame */}
          {projects[3] && <ProjectCard project={projects[3]} basePath="work" />}
        </div>
      </div>

      {showOverflowRows && projects.length > 4 && <HairlineDivider />}

      {showOverflowRows && projects.length > 4 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
          {projects[4] && <ProjectCard project={projects[4]} basePath="work" />}
          {projects[5] && <ProjectCard project={projects[5]} basePath="work" />}
        </div>
      )}

      {showOverflowRows && projects.length > 6 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start pt-8 border-t border-[#262626]">
          {projects.slice(6).map((project) => (
            <ProjectCard key={project.id} project={project} basePath="work" />
          ))}
        </div>
      )}
    </>
  );
}
