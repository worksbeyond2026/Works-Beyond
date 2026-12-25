// The presigned URL signer, checked against the example in the AWS S3 documentation
// ("Authenticating Requests: Using Query Parameters", GET test.txt, 24 hours).
import { test } from "node:test";
import assert from "node:assert/strict";
import { presign } from "../../src/portal/server/storage/sigv4.ts";

test("presigned URLs match the published AWS Signature Version 4 example", () => {
  const url = presign(
    { endpoint: "https://s3.amazonaws.com", bucket: "examplebucket", region: "us-east-1", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", pathStyle: false },
    { method: "GET", key: "test.txt", expiresSeconds: 86400, now: new Date("2013-05-24T00:00:00Z") },
  );
  assert.equal(new URL(url).host, "examplebucket.s3.amazonaws.com");
  assert.equal(new URL(url).searchParams.get("X-Amz-Signature"), "aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
});

test("path style URLs keep the bucket in the path and escape keys", () => {
  const url = new URL(presign(
    { endpoint: "https://acct.r2.cloudflarestorage.com", bucket: "portal", region: "auto", accessKeyId: "k", secretAccessKey: "s", pathStyle: true },
    { method: "PUT", key: "clients/abc/My file (1).pdf", expiresSeconds: 900 },
  ));
  assert.equal(url.host, "acct.r2.cloudflarestorage.com");
  assert.equal(url.pathname, "/portal/clients/abc/My%20file%20%281%29.pdf");
  assert.equal(url.searchParams.get("X-Amz-Expires"), "900");
});
