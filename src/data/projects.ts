export interface Project {
  title: string;
  description: string;
  category: string;
  status: string;
  period: string;
  outcome: string;
  details: string[];
  technologies: string[];
  githubLink?: string;
  caseStudyLink?: string;
  demoLink?: string;
  featured?: boolean;
  previewImage?: string;
  previewAlt?: string;
  previewCaption?: string;
}

export const projects: Project[] = [
  {
    title: "AWS Cloud Threat Detection Lab",
    description: "Investigated automated SSH login attempts against an isolated Linux EC2 honeypot using CloudWatch Logs and Python.",
    category: "Cloud security", status: "Investigation", period: "Featured project", featured: true,
    outcome: "1,278 failed SSH logins from 44 source IPs. One source generated 786 attempts (61.5%).",
    details: [
      "Collected authentication logs in CloudWatch, then parsed source IPs and attempted usernames with Python.",
      "Analyzed 58 unique usernames and documented findings, queries, source-IP context, and cleanup guidance.",
      "Recommended restricting public SSH and using AWS Systems Manager Session Manager. IP geolocation describes infrastructure, not confirmed attacker identity.",
    ],
    technologies: ["AWS EC2", "CloudWatch Logs", "Python", "Linux"],
    githubLink: "https://github.com/Jhesse00/AWS-Cloud-Threat-Detection-Lab",
    caseStudyLink: "https://github.com/Jhesse00/AWS-Cloud-Threat-Detection-Lab/blob/main/reports/final-report.md",
    previewImage: "/assets/projects/aws-ssh-sources.png",
    previewAlt: "Lab chart ranking observed source IPs by SSH event count; one source dominates.",
    previewCaption: "Evidence from the lab investigation: SSH events by source IP. Open image for full-size chart.",
  },
  {
    title: "PowerShell Endpoint Triage Utility",
    description: "Endpoint Triage Pro pairs a PowerShell diagnostic collector with a Windows desktop app for reviewing findings, drafting ticket notes, and exporting HTML or JSON reports.",
    category: "Automation", status: "Windows app", period: "Featured project", featured: true,
    outcome: "One collection pass turns endpoint checks into a reviewable report and escalation notes.",
    details: [
      "Collects network, disk, memory, update, security, event-log, printer, and mapped-drive data.",
      "Shows health warnings, local scan history, and ticket notes; exports HTML and JSON reports.",
      "Runs locally. Administrator rights are optional; restricted fields are marked when unavailable. Review reports for device details before sharing.",
    ],
    technologies: ["PowerShell", "Windows", "Electron", "TypeScript"],
    githubLink: "https://github.com/Jhesse00/endpoint-triage-pro",
    caseStudyLink: "https://github.com/Jhesse00/endpoint-triage-pro#endpoint-triage-pro",
    previewImage: "/assets/projects/endpoint-dashboard.png",
    previewAlt: "Endpoint Triage Pro dashboard before its first scan, showing no saved reports.",
    previewCaption: "Repository screenshot: empty dashboard before the first scan, not diagnostic results. Open image for full size.",
  },
  {
    title: "Metadata Privacy Scanner",
    description: "A privacy-focused browser app that scans files for hidden metadata, flags potential privacy risks, and prepares sanitized images without uploading files.",
    category: "Security tool", status: "Live demo", period: "Hands-on project",
    outcome: "Local-first privacy analysis with no file uploads.",
    details: ["Inspects file details, hashes, image dimensions, and supported JPEG EXIF metadata.", "Flags privacy-sensitive fields and re-encodes supported images for sanitized download.", "Keeps analysis in the browser rather than sending personal files to a server."],
    technologies: ["TypeScript", "Browser APIs", "Privacy"],
    githubLink: "https://github.com/Jhesse00/metadata-scanner",
    caseStudyLink: "https://github.com/Jhesse00/metadata-scanner#metadata-privacy-scanner-web-app",
    demoLink: "/metadata-scanner",
  },
  {
    title: "Home Systems & Networking Lab",
    description: "A Proxmox lab with Windows and Linux virtual machines, Docker services, firewall rules, DNS, and packet-level troubleshooting.",
    category: "Infrastructure", status: "Lab", period: "Hands-on project",
    outcome: "A controlled environment for systems troubleshooting and service monitoring.",
    details: ["Runs Windows and Linux virtual machines alongside Docker services in Proxmox.", "Configures firewall rules and DNS; uses Wireshark to investigate connectivity.", "Tracks container resource use with Prometheus and Grafana. No public repository is available for this lab."],
    technologies: ["Proxmox", "Docker", "Wireshark", "Prometheus", "Grafana"],
  },
];
