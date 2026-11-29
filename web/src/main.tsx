import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import './index.css';
import { AppProvider } from './lib/store';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import PatientRecord from './pages/PatientRecord';
import Stimulation from './pages/Stimulation';
import { Agenda, Bloc, Hcg, Grossesse, Staff } from './pages/Clinical';
import { Embryology, Andrology, Pgt, Cryobank, Thaw, Witness } from './pages/Lab';
import { Consents, VigilancePage, Registry, Billing, Portal } from './pages/Admin';

// Fichier autonome (aperçu hébergé) : routeur en mémoire ; sinon routes dans l'URL (#/agenda…)
const Router = import.meta.env.MODE === 'single' ? MemoryRouter : HashRouter;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <Router>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="agenda" element={<Agenda />} />
            <Route path="patients" element={<Patients />} />
            <Route path="patients/:id" element={<PatientRecord />} />
            <Route path="stimulation" element={<Stimulation />} />
            <Route path="bloc" element={<Bloc />} />
            <Route path="hcg" element={<Hcg />} />
            <Route path="grossesse" element={<Grossesse />} />
            <Route path="staff" element={<Staff />} />
            <Route path="labo/embryologie" element={<Embryology />} />
            <Route path="labo/andrologie" element={<Andrology />} />
            <Route path="labo/pgt" element={<Pgt />} />
            <Route path="labo/cryobanque" element={<Cryobank />} />
            <Route path="labo/decongelation" element={<Thaw />} />
            <Route path="labo/temoin" element={<Witness />} />
            <Route path="admin/consentements" element={<Consents />} />
            <Route path="admin/vigilance" element={<VigilancePage />} />
            <Route path="admin/registre" element={<Registry />} />
            <Route path="admin/facturation" element={<Billing />} />
            <Route path="portail" element={<Portal />} />
            <Route path="*" element={<Dashboard />} />
          </Route>
        </Routes>
      </Router>
    </AppProvider>
  </StrictMode>,
);
