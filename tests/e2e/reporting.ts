import type { Page, TestInfo } from "@playwright/test";

export const attachScreenshot = async (testInfo: TestInfo, page: Page, name: string) => {
	testInfo.attach(name, { body: await page.screenshot(), contentType: "image/png" });
};
