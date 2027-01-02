import { FileInput } from "@core/ui/forms/FileInput";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

it("keeps selected files after resetting the picker and ignores cancellation", () => {
  const onFiles = vi.fn();
  render(<FileInput aria-label="Dokumenty" multiple accept=".txt" onFiles={onFiles} />);
  const input = screen.getByLabelText<HTMLInputElement>("Dokumenty");
  const files = [new File(["a"], "a.txt"), new File(["b"], "b.txt")];
  expect(input).toHaveAttribute("multiple");
  expect(input).toHaveAttribute("type", "file");
  fireEvent.change(input, { target: { files: [] } });
  expect(onFiles).not.toHaveBeenCalled();
  const reset = vi.spyOn(input, "value", "set");
  for (let i = 0; i < 2; i++) fireEvent.change(input, { target: { files } });
  expect(reset).toHaveBeenCalledWith("");
  expect(onFiles).toHaveBeenCalledTimes(2);
  expect(onFiles.mock.calls[0]?.[0]).toEqual(files);
});
