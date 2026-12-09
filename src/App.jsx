import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { ConfigProvider, MeProvider, ToastProvider } from './lib.jsx';
import { Spinner } from './ui.jsx';
import Home from './site/Home.jsx';
import Book from './site/Book.jsx';
import Plans from './site/Plans.jsx';
import { Login, MyBookings, BookingView, Invoice } from './site/Account.jsx';
import { Join } from './site/Join.jsx';
import { Terms, Privacy, Refunds, Contact, Custom, AllEvents, NotFound } from './site/Pages.jsx';

const Partner = lazy(() => import('./partner/Partner.jsx'));
const Admin = lazy(() => import('./admin/Admin.jsx'));

export default function App() {
  return (
    <ToastProvider>
      <ConfigProvider>
        <MeProvider>
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/book" element={<Book />} />
              <Route path="/plans" element={<Plans />} />
              <Route path="/login" element={<Login />} />
              <Route path="/my" element={<MyBookings />} />
              <Route path="/my/:code" element={<BookingView />} />
              <Route path="/my/:code/invoice" element={<Invoice />} />
              <Route path="/join" element={<Join />} />
              <Route path="/events" element={<AllEvents />} />
              <Route path="/custom" element={<Custom />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/refunds" element={<Refunds />} />
              <Route path="/partner/*" element={<Partner />} />
              <Route path="/admin/*" element={<Admin />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </MeProvider>
      </ConfigProvider>
    </ToastProvider>
  );
}
