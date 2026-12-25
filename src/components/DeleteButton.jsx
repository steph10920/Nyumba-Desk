import { supabase } from "../supabase";
import { usePerms } from "../permissions";

export default function DeleteButton({ table, id, onDone, onError, warn = "Delete this record?" }) {
  const { canWrite } = usePerms();
  if (!canWrite(table)) return null;
  const go = async () => {
    if (!confirm(warn)) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) onError?.(error.message); else onDone();
  };
  return <button className="link" onClick={go}>Delete</button>;
}