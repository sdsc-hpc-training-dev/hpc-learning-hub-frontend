export const timings = { contact: 3825, answer: 2775, skip: 2100 };
export const approvedLabels = [
  [
    "HPC basics",
    "Linux & Bash",
    "Python",
    "R programming",
    "Git & GitHub",
    "Slurm jobs",
    "GPU computing",
    "MPI & OpenMP",
    "Containers",
    "Parallel computing",
    "Code performance",
    "Scientific workflows",
    "Data analysis",
    "Data visualization",
    "Bioinformatics",
    "Machine learning",
    "Deep learning",
    "Generative AI",
  ],
  [
    "I’m new to supercomputing.",
    "I’ve run a few jobs on a supercomputer.",
    "I use HPC regularly in my work.",
    "I’m an experienced HPC user.",
  ],
  [
    "Run my first job",
    "Scale up my research",
    "Speed up my code",
    "Work with larger datasets",
    "Try AI and machine learning",
    "Teach or support others",
    "Explore new tools",
    "I’m just curious",
  ],
  [
    "Expanse",
    "Voyager",
    "Other HPC systems",
    "Cloud platforms",
    "My own computer",
    "None yet",
  ],
  [
    "Short tutorials",
    "Recorded workshops",
    "Hands-on exercises",
    "Live training events",
    "Learning paths",
    "Written guides",
  ],
] as const;
import { groups, vocabulary } from "../../vocabulary";
it("pins all 42 approved choices in order", () => {
  expect(
    groups.map((group) =>
      Object.values(new Map(Object.entries(vocabulary)).get(group) ?? {}),
    ),
  ).toEqual(approvedLabels);
});
