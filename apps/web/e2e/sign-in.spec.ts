import { expect, test } from "@playwright/test";

/** The API is stubbed, so this needs the web dev server only. */
test.beforeEach(async ({ page }) => {
  const signedOut = { user: null, session: null, ward: { enabled: false, linked: false } };
  await page.route("**/profiles", (route) => route.fulfill({ status: 401, json: { error: "unauthorized" } }));
  await page.route("**/auth/session", (route) => route.fulfill({ json: signedOut }));
  await page.route("**/auth/login", (route) => route.fulfill({ status: 401, json: { error: "invalid_credentials" } }));
});

test("an empty field is marked, focused and hinted until it is typed in", async ({ page }) => {
  await page.goto("./");
  const username = page.getByRole("textbox", { name: "Username" });
  const password = page.getByLabel("Password", { exact: true });
  const submit = page.getByRole("button", { name: "Sign in", exact: true });

  await submit.click();
  await expect(username).toBeFocused();
  await expect(username).toHaveAttribute("aria-invalid", "true");
  await expect(username).toHaveAccessibleDescription("Enter your username.");

  await username.fill("reader");
  await expect(page.getByText("Enter your username.")).toHaveCount(0);

  await submit.click();
  await expect(password).toBeFocused();
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAccessibleDescription("Enter your password.");
  await password.fill("x");
  await expect(page.getByText("Enter your password.")).toHaveCount(0);
});

test("a refused password is said, cleared and focused", async ({ page }) => {
  await page.goto("./");
  const username = page.getByRole("textbox", { name: "Username" });
  const password = page.getByLabel("Password", { exact: true });

  await username.fill("  reader  ");
  await password.fill("not the password");
  const sent = page.waitForRequest("**/auth/login");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  expect((await sent).postDataJSON()).toEqual({ username: "reader", password: "not the password" });
  await expect(page.getByRole("alert")).toHaveText("Wrong username or password.");
  await expect(password).toHaveValue("");
  await expect(password).toBeFocused();
  await expect(username).toHaveValue("  reader  ");
});
