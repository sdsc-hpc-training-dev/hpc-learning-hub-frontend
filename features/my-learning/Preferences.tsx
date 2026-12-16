import {
  BookOpenCheck,
  BrainCircuit,
  Cpu,
  SquareTerminal,
  Target,
  UserRound,
  X,
} from "lucide-react";
import { groups, vocabulary, type Group, type Choices } from "./vocabulary";

export const labels = [
  "Topics",
  "HPC experience",
  "Goals",
  "Computing resources",
  "Learning formats",
];
export const icons = [
  UserRound,
  BrainCircuit,
  SquareTerminal,
  Target,
  Cpu,
  BookOpenCheck,
];
export const questions = (name: string) => [
  `Hi ${name}, what would you like to learn?`,
  `${name}, how familiar are you with HPC?`,
  `What brings you here, ${name}?`,
  `${name}, which computing resources do you use?`,
  `One last thing, ${name}. How do you like to learn?`,
];
export function answersFor(choices: Choices, group: Group): string[] {
  return new Map(Object.entries(choices)).get(group) ?? [];
}
const pools = new Map(
  Object.entries(vocabulary).map(([group, options]) => [
    group,
    Object.entries<string>(options),
  ]),
);
function options(group: Group) {
  return pools.get(group) ?? [];
}
function editLabel(group: Group, choices: Choices) {
  if (!answersFor(choices, group).length) return "Choose";
  return group === "experience" ? "Change" : "Add more";
}
export function selectedLabels(group: Group, selected: Choices) {
  return options(group)
    .filter(([key]) => answersFor(selected, group).includes(key))
    .map(([, label]) => label);
}
export function message(
  current: number,
  name: string,
  answers: string[],
): string[] {
  if (!current)
    return [
      `Thanks, ${name}!`,
      "Now we know what to call you. Let’s get to know you a little better.",
    ];
  if (!answers.length) {
    return [
      `No problem, ${name}.`,
      current === groups.length
        ? "Let’s head to My Learning."
        : "You can come back to this one later.",
    ];
  }
  return answeredMessage(current, name, answers);
}
function namedResource(answers: string[]) {
  return answers.length === 1 && ["Expanse", "Voyager"].includes(answers[0]);
}
function answeredMessage(current: number, name: string, answers: string[]) {
  const first = answers[0];
  switch (current) {
    case 1: {
      const topics =
        answers.length > 2
          ? `your ${String(answers.length)} topics`
          : answers.join(" and ");
      return [`Got it, ${name}!`, `Adding ${topics} to your interests…`];
    }
    case 2: {
      const experience = [
        "We’ll start with the basics.",
        "Let’s build on those first few jobs.",
        "Let’s find techniques you can use in your work.",
        "Let’s dig into advanced topics.",
      ];
      return [
        `Thanks, ${name}.`,
        experience[Object.values<string>(vocabulary.experience).indexOf(first)],
      ];
    }
    case 3:
      return [
        `That helps, ${name}!`,
        answers.length === 1
          ? `Keeping your goal in mind: “${first}”`
          : "Bringing your learning goals together…",
      ];
    case 4:
      if (first === "None yet")
        return [
          `That’s fine, ${name}.`,
          "You don’t need a supercomputer to get started.",
        ];
      return [
        `Almost there, ${name}!`,
        namedResource(answers)
          ? `Adding ${first} to your computing resources…`
          : "Adding your computing resources…",
      ];
    case 5:
      return [`You’re all set, ${name}!`, "Let’s head to My Learning."];
    default:
      throw new RangeError("Invalid step");
  }
}

interface Props {
  group: Group;
  choices: Choices;
  change: (value: Choices) => void;
}
function toggle({ group, choices, change }: Props, key: string) {
  const current = answersFor(choices, group);
  let values = [...current.filter((k) => k !== "none"), key];
  if (current.includes(key)) {
    values = current.filter((k) => k !== key);
  } else if (
    group === "experience" ||
    (group === "resources" && key === "none")
  ) {
    values = [key];
  }

  change({ ...choices, [group]: values });
}
export function Options(props: Readonly<Props>) {
  const { group, choices } = props;
  return (
    <fieldset className="pilot-options">
      <legend>
        {group === "experience"
          ? "Choose one answer."
          : "Choose as many as you like."}
      </legend>
      {options(group).map(([key, text]) => (
        <label key={key}>
          <input
            name={group}
            type={group === "experience" ? "radio" : "checkbox"}
            checked={answersFor(choices, group).includes(key)}
            onChange={() => {
              toggle(props, key);
            }}
          />
          {text}
        </label>
      ))}
    </fieldset>
  );
}
export function Preferences({
  choices,
  change,
}: Readonly<Omit<Props, "group">>) {
  return (
    <section>
      <h2>Learning preferences</h2>
      {groups.map((group, i) => {
        const Icon = icons.at(i + 1) ?? UserRound;
        const props = { group, choices, change };
        return (
          <div className="pilot-group" key={group}>
            <strong>
              <Icon aria-hidden size={22} />
              {labels.at(i)}
            </strong>
            <div>
              {options(group).map(
                ([key, text]) =>
                  answersFor(choices, group).includes(key) && (
                    <button
                      key={key}
                      type="button"
                      className="pilot-chip"
                      aria-label={`Remove ${text}`}
                      onClick={() => {
                        toggle(props, key);
                      }}
                    >
                      {text}
                      <X size={15} aria-hidden />
                    </button>
                  ),
              )}
            </div>
            <details>
              <summary aria-label={`Edit ${labels.at(i) ?? group}`}>
                {editLabel(group, choices)}
              </summary>
              <Options {...props} />
              <button
                type="button"
                className="text-link"
                onClick={(event) => {
                  const parent = event.currentTarget.closest("details");
                  if (parent) {
                    parent.open = false;
                    parent.querySelector("summary")?.focus();
                  }
                }}
              >
                Done
              </button>
            </details>
          </div>
        );
      })}
    </section>
  );
}
