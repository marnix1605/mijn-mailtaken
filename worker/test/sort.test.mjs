// Keyword sorting of mails (src/sort.js).
import test from "node:test";
import assert from "node:assert/strict";
import { cleanSubject, findDue, sortMail } from "../src/sort.js";

const TODAY = "2026-12-15";
const mail = (subject, snippet = "", date = "2026-12-14T09:00:00Z", from = "Proximus") => ({ subject, snippet, date, from });

test("deadline after a deadline word, in the forms mails use", () => {
  assert.equal(findDue("Vervaldatum: 18/12/2026", "2026-12-14", TODAY), "2026-12-18");
  assert.equal(findDue("Gelieve te betalen uiterlijk 5 januari", "2026-12-14", TODAY), "2027-01-05");
  assert.equal(findDue("Graag ten laatste op 20.12 terugsturen", "2026-12-14", TODAY), "2026-12-20");
  assert.equal(findDue("deadline 03-01-27", "2026-12-14", TODAY), "2027-01-03");
});

test("no deadline for a date without a deadline word, a date long past or far away, or no real date", () => {
  assert.equal(findDue("Je bestelling van 12/12 is verzonden", "2026-12-14", TODAY), "");
  assert.equal(findDue("Vervaldatum 01/06/2026", "2026-12-14", TODAY), "");
  assert.equal(findDue("uiterlijk 31/02", "2026-12-14", TODAY), "");
  assert.equal(findDue("uiterlijk 1/12/2027", "2026-12-14", TODAY), "");
});

test("buckets", () => {
  assert.equal(sortMail(mail("Factuur december", "Vervaldatum 16/12/2026"), TODAY).bucket, "vandaag");
  assert.equal(sortMail(mail("Factuur december", "Te betalen voor 28/12/2026"), TODAY).bucket, "week");
  assert.equal(sortMail(mail("Factuur december", "Bedankt voor je vertrouwen"), TODAY).bucket, "week");
  assert.equal(sortMail(mail("Herinnering: schoolrekening"), TODAY).bucket, "vandaag");
  assert.equal(sortMail(mail("Onze nieuwsbrief van december", "factuur? Nee, korting!"), TODAY).bucket, "info");
  assert.equal(sortMail(mail("Je verificatiecode is 123456"), TODAY).bucket, "info");
  assert.equal(sortMail(mail("Je pakket is onderweg"), TODAY).bucket, "info");
});

test("the task is the subject without RE:/FW:, with the sender and deadline", () => {
  const r = sortMail(mail("RE: Fwd: Formulier opvang invullen", "uiterlijk 22 december"), TODAY);
  assert.deepEqual(r, { bucket: "week", task: "Formulier opvang invullen", why: "", due: "2026-12-22" });
  assert.equal(cleanSubject(""), "(geen onderwerp)");
});
