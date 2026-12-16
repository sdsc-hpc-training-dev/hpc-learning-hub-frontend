import { render, screen } from "@testing-library/react";
import TopicIcon from "../TopicIcon";

it("shows one local decorative drawing and a text label, including for unknown keys", () => {
  const { container, rerender } = render(<TopicIcon iconKey="python" />);
  expect(screen.getByText("Python")).toBeInTheDocument();
  expect(container.querySelectorAll("svg[aria-hidden=true]")).toHaveLength(1);
  rerender(<TopicIcon iconKey="/invalid.svg" />);
  expect(screen.getByText("Training material")).toBeInTheDocument();
  expect(container.querySelector("[data-review]")).toBeTruthy();
  expect(container.querySelector("img")).toBeNull();
});
