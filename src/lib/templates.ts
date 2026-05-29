import templateData from "@/data/template.json";

export type TemplateIcon = "whoami" | "docker" | "demo" | "vote";

export type StarterTemplate = {
  id: string;
  name: string;
  description: string;
  gitUrl: string;
  dockerfilePath: string;
  port: number;
  icon: TemplateIcon;
};

export const starterTemplates = templateData.templates as StarterTemplate[];
