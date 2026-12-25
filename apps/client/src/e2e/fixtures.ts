import { expect, test as base } from "@playwright/test";

import { trackPageErrors } from "./helpers/console";

export const test = base.extend<{ assertNoPageErrors: undefined }>({
  assertNoPageErrors: [
    async ({ page }, use) => {
      const errors = trackPageErrors(page);
      await use(undefined);
      expect(errors, errors.join("\n")).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
