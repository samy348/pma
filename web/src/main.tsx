import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import './index.css';
import { AppProvider } from './lib/store';
import { I18nProvider } from './i18n';
import { AuthProvider, RequireAuth } from './lib/auth';
import { DEMO } from './lib/api';
import Login from './pages/Login';
import PatientsApi from './pages/api/PatientsApi';
import DossierApi from './pages/api/DossierApi';
import StimulationApi from './pages/api/StimulationApi';
import DashboardApi from './pages/api/DashboardApi';
import AgendaApi from './pages/api/AgendaApi';
import FacturationApi from './pages/api/FacturationApi';
import ConsentementsApi from './pages/api/ConsentementsApi';
import CryobanqueApi from './pages/api/CryobanqueApi';
import BlocApi from './pages/api/BlocApi';
import EmbryologieApi from './pages/api/EmbryologieApi';
import HcgApi from './pages/api/HcgApi';
import TemoinApi from './pages/api/TemoinApi';
import GrossesseApi from './pages/api/GrossesseApi';
import AndrologieApi from './pages/api/AndrologieApi';
import VigilanceApi from './pages/api/VigilanceApi';
import StaffApi from './pages/api/StaffApi';
import PgtApi from './pages/api/PgtApi';
import DecongelationApi from './pages/api/DecongelationApi';
import RappelsApi from './pages/api/RappelsApi';
import PatientPortal from './pages/portal/PatientPortal';
import PortalInfo from './pages/api/PortalInfo';
import { RappelsDemo } from './pages/Admin';
import StatsApi from './pages/api/StatsApi';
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
    <I18nProvider>
    <AppProvider>
      <Router>
        <AuthProvider>
        <Routes>
          <Route path="connexion" element={<Login />} />
          {!DEMO && <Route path="p" element={<PatientPortal />} />}
          <Route element={<RequireAuth><Layout /></RequireAuth>}>
            <Route index element={DEMO ? <Dashboard /> : <DashboardApi />} />
            <Route path="agenda" element={DEMO ? <Agenda /> : <AgendaApi />} />
            {/* Écrans reliés à l'API (versions démo conservées pour l'aperçu autonome) */}
            <Route path="patients" element={DEMO ? <Patients /> : <PatientsApi />} />
            <Route path="patients/:id" element={DEMO ? <PatientRecord /> : <DossierApi />} />
            <Route path="stimulation" element={DEMO ? <Stimulation /> : <StimulationApi />} />
            <Route path="bloc" element={DEMO ? <Bloc /> : <BlocApi />} />
            <Route path="hcg" element={DEMO ? <Hcg /> : <HcgApi />} />
            <Route path="grossesse" element={DEMO ? <Grossesse /> : <GrossesseApi />} />
            <Route path="staff" element={DEMO ? <Staff /> : <StaffApi />} />
            <Route path="labo/embryologie" element={DEMO ? <Embryology /> : <EmbryologieApi />} />
            <Route path="labo/andrologie" element={DEMO ? <Andrology /> : <AndrologieApi />} />
            <Route path="labo/pgt" element={DEMO ? <Pgt /> : <PgtApi />} />
            <Route path="labo/cryobanque" element={DEMO ? <Cryobank /> : <CryobanqueApi />} />
            <Route path="labo/decongelation" element={DEMO ? <Thaw /> : <DecongelationApi />} />
            <Route path="labo/temoin" element={DEMO ? <Witness /> : <TemoinApi />} />
            <Route path="admin/consentements" element={DEMO ? <Consents /> : <ConsentementsApi />} />
            <Route path="admin/vigilance" element={DEMO ? <VigilancePage /> : <VigilanceApi />} />
            <Route path="admin/registre" element={DEMO ? <Registry /> : <StatsApi />} />
            <Route path="admin/facturation" element={DEMO ? <Billing /> : <FacturationApi />} />
            <Route path="admin/rappels" element={DEMO ? <RappelsDemo /> : <RappelsApi />} />
            <Route path="portail" element={DEMO ? <Portal /> : <PortalInfo />} />
            <Route path="*" element={DEMO ? <Dashboard /> : <DashboardApi />} />
          </Route>
        </Routes>
        </AuthProvider>
      </Router>
    </AppProvider>
    </I18nProvider>
  </StrictMode>,
);

// Application installable et disponible pendant une coupure réseau (fichiers de l'application seulement).
// Le navigateur n'autorise le service worker qu'en HTTPS ou sur localhost : sur le réseau de la clinique,
// servir l'application en HTTPS (voir docs/deploiement.md).
if (import.meta.env.PROD && !DEMO && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
