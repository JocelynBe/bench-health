import { Suspense } from "react";
import { Loading } from "../_components/ui";
import { EnrollForm } from "./EnrollForm";

export const metadata = { title: "Enroll · Knee PT trial" };

export default function EnrollPage() {
  return (
    <Suspense fallback={<Loading />}>
      <EnrollForm />
    </Suspense>
  );
}
