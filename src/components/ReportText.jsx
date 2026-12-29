import { ITEMS } from "../inspection";

// What the tenant reads before signing a condition report
export default function ReportText({ report }) {
  return (
    <>
      <h2>{report.kind === "in" ? "MOVE-IN" : "MOVE-OUT"} CONDITION REPORT</h2>
      <p>Recorded on {report.done_on}</p>
      {ITEMS.map((i) => <p className="row" key={i}><span>{i}{report.items[i]?.note && ` (${report.items[i].note})`}</span><b>{report.items[i]?.c}</b></p>)}
      {report.signed_at && <p>Signed by {report.signed_name} <img className="signature" src={report.signature} alt="Tenant's signature" /></p>}
    </>
  );
}
