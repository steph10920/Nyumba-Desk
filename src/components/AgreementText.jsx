// One signature line: the saved signature, or a note that it is still to come
function Signed({ who, name, id, image, at }) {
  return image
    ? <p className="sign">{who}: {name}{id ? `, ID ${id}` : ""} <img className="signature" src={image} alt={`${who}'s signature`} />{at && ` Date: ${new Date(at).toLocaleString("en-GB")}`}</p>
    : <p className="sign">{who}: awaiting online signature</p>;
}

export default function AgreementText({ copy, signed }) {
  const filled = (l) => {
    if (signed?.student_reg && l.startsWith("Student REG")) return `Student REG: ${signed.student_reg}`;
    if (signed?.work_place && l.startsWith("Place of work")) return `Place of work: ${signed.work_place}`;
    return l;
  };
  return (
    <>
      <h2>TENANCY AGREEMENT</h2>
      {signed?.signed_at ? <p>Signed by the tenant on {new Date(signed.signed_at).toLocaleDateString("en-GB")}</p> : <p>This Tenancy Agreement is made on this ___ day of ______ 20___</p>}
      <p><b>BETWEEN:</b><br />Landlord Name: {copy.landlord}<br />ID/Passport No: {copy.idNo}<br />Phone: {copy.phone}</p>
      <p><b>AND:</b><br />Tenant Name: {copy.tenant}<br />ID/Passport No: {signed?.tenant_id_no || "________________"}<br />Phone: {copy.tenantPhone}</p>
      {copy.text.split("\n").map(filled).map((l, i) => (l.startsWith("# ") ? <h3 key={i}>{l.slice(2)}</h3> : <p key={i}>{l}</p>))}
      <div className="signatures">
        <Signed who="Landlord" name={signed?.landlord_signed_name} image={signed?.landlord_signature} at={signed?.landlord_signed_at} />
        <Signed who="Tenant" name={signed?.signed_name} id={signed?.tenant_id_no} image={signed?.signature} at={signed?.signed_at} />
        <Signed who="Witness" name={signed?.witness_name} id={signed?.witness_id_no} image={signed?.witness_signature} at={signed?.witness_signature && signed?.signed_at} />
      </div>
    </>
  );
}
