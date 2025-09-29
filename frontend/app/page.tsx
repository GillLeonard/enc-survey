import { AppLayout } from "@/components/Layout/AppLayout";
import { StatsCards } from "@/components/Dashboard/StatsCards";
import { RecentActivity } from "@/components/Dashboard/RecentActivity";
import { QuickActions } from "@/components/Dashboard/QuickActions";

export default function Home() {
  return (
    <AppLayout title="Dashboard">
      <div className="fade-in">
        <StatsCards />
        
        <div className="grid-2">
          <QuickActions />
          <RecentActivity />
        </div>
      </div>
    </AppLayout>
  );
}


