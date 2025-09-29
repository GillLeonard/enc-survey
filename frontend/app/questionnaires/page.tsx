import { AppLayout } from "@/components/Layout/AppLayout";
import { QuestionnaireBrowser } from "@/components/Questionnaires/QuestionnaireBrowser";

export default function QuestionnairesPage() {
  return (
    <AppLayout title="Browse Surveys">
      <QuestionnaireBrowser />
    </AppLayout>
  );
}
