import { AppLayout } from "@/components/Layout/AppLayout";
import { QuestionnaireCreator } from "@/components/Questionnaires/QuestionnaireCreator";

export default function CreateSurveyPage() {
  return (
    <AppLayout title="Create Survey">
      <QuestionnaireCreator />
    </AppLayout>
  );
}
