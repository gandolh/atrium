import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MovedToDefault } from "./MovedToDefault.js";

const said = (noteCount: number, projectCount: number) =>
  renderToStaticMarkup(
    createElement(MovedToDefault, { name: "Ana", defaultName: "Default", noteCount, projectCount }),
  ).replace(/<[^>]*>/g, "");

describe("what the delete dialog says will move", () => {
  it("names notes and projects", () => {
    assert.equal(
      said(3, 2),
      "Ana has 3 notes and 2 LaTeX projects. Deleting will move them to Default. Reading progress is still permanently removed.",
    );
  });
  it("leaves the projects out when there are none", () => {
    assert.equal(
      said(3, 0),
      "Ana has 3 notes. Deleting will move them to Default. Reading progress is still permanently removed.",
    );
  });
  it("leaves the notes out when there are none", () => {
    assert.equal(
      said(0, 1),
      "Ana has 1 LaTeX project. Deleting will move it to Default. Reading progress is still permanently removed.",
    );
  });
  it("says them for one note and one project", () => {
    assert.equal(
      said(1, 1),
      "Ana has 1 note and 1 LaTeX project. Deleting will move them to Default. Reading progress is still permanently removed.",
    );
  });
});
