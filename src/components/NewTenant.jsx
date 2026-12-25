import AddForm from "./AddForm";
import { TENANT_FIELDS } from "../fields";

// The property is already chosen; the house and rent are set with "Assign house"
export default function NewTenant({ propertyId, onDone }) {
  return <AddForm table="tenants" fields={TENANT_FIELDS} defaults={{ property_id: propertyId }} button="Add tenant" onDone={onDone} />;
}
