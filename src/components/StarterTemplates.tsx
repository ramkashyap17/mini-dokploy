import { useRef } from "react";
import {
  starterTemplates,
  type StarterTemplate,
  type TemplateIcon,
} from "@/lib/templates";

function IconWhoami() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M8 12h8M12 8v8"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconDocker() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M21 10c-.2-.7-.8-1.2-1.5-1.2H18v-.8c0-.6-.5-1.1-1.1-1.1h-1.2V6.2c0-.6-.5-1.1-1.1-1.1H4.1C3.5 5.1 3 5.6 3 6.2v11.6c0 .6.5 1.1 1.1 1.1h14.6c.6 0 1.1-.5 1.1-1.1v-1.1h1.5c.9 0 1.6-.7 1.6-1.6v-.9c0-.6-.4-1.1-.9-1.3l.1-.9z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M7 8.5h1.8M10 8.5h1.8M13 8.5h1.8M7 11h1.8M10 11h1.8"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconDemo() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M12 12l8-4.5M12 12v9M12 12L4 7.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconVote() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect
        x="5"
        y="4"
        width="14"
        height="16"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M9 9h6M9 13h4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M16 15l2 2 4-4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCreate() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 5v14M5 12h14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TemplateIconView({ icon }: { icon: TemplateIcon }) {
  switch (icon) {
    case "whoami":
      return <IconWhoami />;
    case "docker":
      return <IconDocker />;
    case "demo":
      return <IconDemo />;
    case "vote":
      return <IconVote />;
    default:
      return <IconDemo />;
  }
}

export function StarterTemplates({
  onCreateClick,
  onSelectTemplate,
}: {
  onCreateClick: () => void;
  onSelectTemplate: (template: StarterTemplate) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>(".template-card");
    const delta = card ? card.offsetWidth + 12 : 160;
    track.scrollBy({ left: direction * delta, behavior: "smooth" });
  };

  return (
    <section className="template-carousel-section" aria-label="Create and starter templates">
      <div className="template-carousel-nav">
        <button
          type="button"
          className="btn btn-secondary btn-sm template-nav-btn"
          aria-label="Scroll left"
          onClick={() => scroll(-1)}
        >
          ‹
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm template-nav-btn"
          aria-label="Scroll right"
          onClick={() => scroll(1)}
        >
          ›
        </button>
      </div>

      <div className="template-carousel-wrap">
        <div ref={trackRef} className="template-carousel" role="list">
          <button
            type="button"
            role="listitem"
            className="template-card template-card-create"
            onClick={onCreateClick}
          >
            <span className="template-card-visual">
              <span className="template-card-icon template-card-icon-create">
                <IconCreate />
              </span>
            </span>
            <span className="template-card-text">
              <span className="template-card-name">Create Deployment</span>
              <span className="template-card-desc">
                Deploy any Git repo with a Dockerfile.
              </span>
            </span>
          </button>

          {starterTemplates.map((template) => (
            <button
              key={template.id}
              type="button"
              role="listitem"
              className="template-card"
              onClick={() => onSelectTemplate(template)}
            >
              <span className="template-card-visual">
                <span
                  className={`template-card-icon template-card-icon-${template.icon}`}
                >
                  <TemplateIconView icon={template.icon} />
                </span>
              </span>
              <span className="template-card-text">
                <span className="template-card-name">{template.name}</span>
                <span className="template-card-desc">{template.description}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
