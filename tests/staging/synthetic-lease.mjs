export function syntheticLease(now = new Date()) {
  const future = (days) => new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  const lines = [
    "Residential lease: synthetic staging fixture",
    "Example Properties leases Unit 2 to Sample Renter. Both parties are fictional.",
    `The fixed term starts on ${future(30)} and ends on ${future(365)}.`,
    "Monthly rent is $1,200 and is due on the first day of each month.",
    `Written non-renewal notice is required 60 days before expiry, by ${future(305)}.`,
    "Without timely notice, the lease renews for one year on the same terms.",
  ];
  const text = lines.map((line) => `(${line}) Tj T*`).join("\n");
  const stream = `BT /F1 12 Tf 22 TL 48 740 Td\n${text}\nET\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];

  // The PDF cross-reference table tracks each object's byte offset.
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(pdf).toString().padStart(10, "0");
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${offset} 00000 n \n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}`;
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}
