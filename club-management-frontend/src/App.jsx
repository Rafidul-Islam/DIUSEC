import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import Navbar from "./components/layout/Navbar";
import Footer from "./components/layout/Footer";
import Home from "./pages/Home";
import Magazine from "./pages/Magazine";
import WingPage from "./pages/WingPage";
import NotFound from "./pages/NotFound";
import Events from "./pages/Events";
import EventDetail from "./pages/EventDetail";
import { useParams } from "react-router-dom";
import RegistrationStatus from "./pages/RegistrationStatus";
import RegisterSuccess from "./pages/RegisterSuccess";
import PaymentResult from "./pages/PaymentResult";
import AdminLayout, { RequireAdmin } from "./components/admin/AdminLayout";
import AdminLogin from "./pages/admin/Login";
import Dashboard from "./pages/admin/Dashboard";
import AdminRegistrations from "./pages/admin/Registrations";
import AdminMembers from "./pages/admin/Members";
import AdminEvents from "./pages/admin/AdminEvents";
import AdminPayments from "./pages/admin/Payments";
import AdminEmails from "./pages/admin/Emails";
import AdminAudit from "./pages/admin/Audit";
import { RegistrationForm } from "./pages/RegistrationForm";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";

function AppContent() {
  return (
    <div className={` bg-white dark:bg-slate-950`}>
      <Navbar />
      <main className="bg-white dark:bg-slate-950">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/magazine" element={<Magazine />} />
          <Route path="/wing/:wingId" element={<WingPage />} />
          <Route path="/registration-form" element={<RegistrationForm />} />
          <Route path="/register/success" element={<RegisterSuccess />} />
          <Route path="/register/status" element={<RegistrationStatus />} />
          <Route path="/payment/result" element={<PaymentResult />} />
          <Route path="/events" element={<Events />} />
          <Route path="/events/:id" element={<EventDetailRoute />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <AdminLayout />
              </RequireAdmin>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="registrations" element={<AdminRegistrations />} />
            <Route path="members" element={<AdminMembers />} />
            <Route path="events" element={<AdminEvents />} />
            <Route path="payments" element={<AdminPayments />} />
            <Route path="emails" element={<AdminEmails />} />
            <Route path="audit" element={<AdminAudit />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      <Analytics></Analytics>
      <SpeedInsights></SpeedInsights>
    </div>
  );
}

function EventDetailRoute() {
  const { id } = useParams();
  return <EventDetail key={id} />;
}

function App() {
  return (
    <Router>
      <AppContent />
    </Router>
  );
}

export default App;
