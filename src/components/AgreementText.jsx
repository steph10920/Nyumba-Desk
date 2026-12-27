export default function AgreementText({ copy, signed }) {
  return (
    <>
      <h2>TENANCY AGREEMENT</h2>
      {signed?.signed_at ? <p>Signed by the tenant on {new Date(signed.signed_at).toLocaleDateString("en-GB")}</p> : <p>This Tenancy Agreement is made on this ___ day of ______ 20___</p>}
      <p><b>BETWEEN:</b><br />Landlord Name: {copy.landlord}<br />ID/Passport No: {copy.idNo}<br />Phone: {copy.phone}</p>
      <p><b>AND:</b><br />Tenant Name: {copy.tenant}<br />ID/Passport No: ________________<br />Phone: {copy.tenantPhone}</p>
      {copy.text.split("\n").map((l, i) => (l.startsWith("# ") ? <h3 key={i}>{l.slice(2)}</h3> : <p key={i}>{l}</p>))}
      {["Landlord", "Tenant", "Witness"].map((who) =>
        who === "Tenant" && signed?.signed_at ? (
          <p key={who} className="sign">Tenant name: {signed.signed_name} <img className="signature" src={signed.signature} alt="Tenant's signature" /> Date: {new Date(signed.signed_at).toLocaleString("en-GB")}</p>
        ) : (
          <p key={who} className="sign">{who} name: ______________________ Signature: ________________ Date: __________</p>
        ))}
    </>
  );
}
