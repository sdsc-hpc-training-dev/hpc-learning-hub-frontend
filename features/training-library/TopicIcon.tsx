import {
  Laptop,
  SquareTerminal,
  Layers,
  ChartNoAxesCombined,
  Cpu,
  CodeXml,
  Network,
  Gauge,
  BrainCircuit,
  Dna,
  ShieldCheck,
  Database,
  GitFork,
  Cloud,
  BriefcaseBusiness,
  GraduationCap,
  CalendarDays,
  Server,
  BookOpen,
} from "lucide-react";

const categories = new Map([
  ["notebooks", { label: "Jupyter notebooks", Icon: Laptop }],
  ["batch", { label: "Slurm & batch jobs", Icon: SquareTerminal }],
  ["containers", { label: "Containers", Icon: Layers }],
  ["visualization", { label: "Data visualization", Icon: ChartNoAxesCombined }],
  ["gpu", { label: "GPU computing", Icon: Cpu }],
  ["python", { label: "Python", Icon: CodeXml }],
  ["linux", { label: "Linux & Bash", Icon: SquareTerminal }],
  ["parallel", { label: "Parallel computing", Icon: Network }],
  ["performance", { label: "Performance", Icon: Gauge }],
  ["ai", { label: "AI & machine learning", Icon: BrainCircuit }],
  ["biology", { label: "Life sciences", Icon: Dna }],
  ["security", { label: "Cybersecurity", Icon: ShieldCheck }],
  ["data", { label: "Data science & storage", Icon: Database }],
  ["workflow", { label: "Scientific workflows", Icon: GitFork }],
  ["cloud", { label: "Cloud computing", Icon: Cloud }],
  ["programming", { label: "Programming", Icon: CodeXml }],
  ["opportunities", { label: "Opportunities", Icon: BriefcaseBusiness }],
  ["education", { label: "Education & training", Icon: GraduationCap }],
  ["events", { label: "Events & community", Icon: CalendarDays }],
  ["basics", { label: "HPC basics", Icon: Server }],
  ["general", { label: "Training material", Icon: BookOpen }],
]);

export default function TopicIcon({
  iconKey,
  compact = false,
}: Readonly<{
  iconKey?: string | null;
  compact?: boolean;
}>) {
  const category = categories.get(iconKey ?? "");
  const { label, Icon } = category ?? {
    label: "Training material",
    Icon: BookOpen,
  };
  return (
    <span
      data-topic={category ? iconKey : "general"}
      data-review={!category || undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        color: "#006599",
        fontSize: "0.92rem",
        fontWeight: 700,
      }}
    >
      <Icon
        aria-hidden="true"
        size={compact ? 18 : 34}
        style={
          compact
            ? undefined
            : {
                background: "#e5f3f9",
                borderRadius: "50%",
                padding: 7,
                boxSizing: "border-box",
              }
        }
      />
      {!compact && label}
    </span>
  );
}
