import { expect, test } from "bun:test";
import { errorDetails } from "../utils/error-details";
test("extracts plain SDK errors while redacting configured credentials", () => {
  expect(errorDetails({message:"Invalid api_key private-key",http_code:401,request:{secret:"hidden"}},["private-key"]))
    .toBe("HTTP 401 Invalid api_key [redacted]");
});
test("handles standard errors, strings, missing errors and filesystem codes", () => {
  expect(errorDetails(new Error("Upload failed"))).toBe("Upload failed");
  expect(errorDetails({message:"Permission denied",code:"EACCES"})).toBe("EACCES Permission denied");
  expect(errorDetails("Failed\nrequest")).toBe("Failed request");
  expect(errorDetails(null)).toBe("Unknown error");
});
