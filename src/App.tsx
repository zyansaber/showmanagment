import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import {
  LayoutDashboard,
  Calendar,
  Users,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  FileSpreadsheet,
  Wallet,
  Banknote,
  Calculator,
  ListTree,
  Mail,
  FilePlus2,
} from 'lucide-react';
import Dashboard from './pages/Dashboard';
import ShowCalendar from './pages/ShowCalendar';
import ShowDetail from './pages/ShowDetail';
import ShowManagement from './pages/ShowManagement';
import TeamManagement from './pages/TeamManagement';
import PowerBI from './pages/PowerBI';
import OrdersAndSales from './pages/OrdersAndSales';
import ShowBudgetExpense from './pages/ShowBudgetExpense';
import Finance from './pages/Finance';
import FinanceDetail from './pages/FinanceDetail';
import AdminLogin from './pages/AdminLogin';
import AdminSettings from './pages/AdminSettings';
import BudgetSetting from './pages/BudgetSetting';
import ShowTeamAssignments from './pages/ShowTeamAssignments';
import ShowExcelList from './pages/ShowExcelList';
import TeamMemberProfile from './pages/TeamMemberProfile';
import TicketAndBooking from './pages/TicketAndBooking';
import TicketBookingConfirm from './pages/TicketBookingConfirm';
import TicketApproval from './pages/TicketApproval';
import EmailJsSettings from './pages/EmailJsSettings';
import ShowApplication from './pages/ShowApplication';
import ShowApplicationConfirm from './pages/ShowApplicationConfirm';
import ShowApplicationFinance from './pages/ShowApplicationFinance';
import ScheduleDealerMappingPage from './pages/ScheduleDealerMapping';
import { AuthProvider, useAuth } from './context/AuthContext';
import ShowYearSwitch from './components/ShowYearSwitch';
import { activeYear } from './lib/showYear';

const queryClient = new QueryClient();

function Sidebar({ isOpen, setIsOpen }: { isOpen: boolean; setIsOpen: (open: boolean) => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();

  const menuSections = [
    {
      title: 'Basic Show Info.',
      items: [
        { icon: FilePlus2, label: 'Show Application', path: '/show-application', featured: true },
        { icon: LayoutDashboard, label: 'Dashboard', path: '/' },
        { icon: Calendar, label: 'Show Calendar', path: '/calendar' },
        { icon: Briefcase, label: 'Show Management', path: '/shows' },
        { icon: FileSpreadsheet, label: 'Orders & Sales', path: '/orders' },
        { icon: Users, label: 'Show Team', path: '/show-team' },
        { icon: FileSpreadsheet, label: 'Ticket & Booking', path: '/ticket_and_booking' },
        { icon: Mail, label: 'EmailJS', path: '/emailjs', adminOnly: true },
      ],
    },
    {
      title: 'Finance',
      items: [
        { icon: Banknote, label: 'Finance Code', path: '/finance' },
        { icon: ListTree, label: 'Finance Detail', path: '/finance-detail' },
        { icon: Wallet, label: 'Finance Result', path: '/budget' },
        { icon: Calculator, label: 'Budget setting', path: '/budget-setting', adminOnly: true },
      ],
    },
    {
      title: 'Admin',
      items: [
        { icon: Users, label: 'Team Management', path: '/team' },
      ],
    },
  ];


  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}
      
      {/* Sidebar */}
      <aside
        className={`
          fixed top-0 left-0 z-50 h-screen bg-gradient-to-b from-slate-900 to-slate-800 text-white
          transition-all duration-300 ease-in-out
          ${isOpen ? 'w-64' : 'w-0 lg:w-20'}
          ${isOpen ? 'translate-x-0' : 'invisible -translate-x-full lg:visible lg:translate-x-0'}
        `}
      >
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-slate-700">
            {isOpen && (
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center font-bold">
                  S
                </div>
                <span className="font-bold text-lg">Show Manager</span>
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsOpen(!isOpen)}
              className="text-white hover:bg-slate-700 lg:hidden"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
            {menuSections.map((section, index) => (
              <div key={section.title ?? index} className="space-y-2">
                {section.title && isOpen && (
                  <p className="px-3 text-xs uppercase tracking-wide text-slate-400">{section.title}</p>
                )}
                {section.items.map((item) => {
                  if (item.adminOnly && user?.role !== 'admin') {
                    return null;
                  }
                  const Icon = item.icon;
                  const isActive = location.pathname === item.path;

                  return (
                    <Button
                      key={item.path}
                      variant={item.featured ? 'default' : 'ghost'}
                      className={item.featured
                        ? `w-full justify-start gap-3 rounded-2xl border border-cyan-200 bg-gradient-to-r from-cyan-400 via-blue-500 to-indigo-600 font-black text-white shadow-lg shadow-cyan-500/30 ring-2 ring-cyan-200/40 hover:scale-[1.02] hover:from-cyan-300 hover:to-indigo-500 ${!isOpen ? 'lg:justify-center' : ''}`
                        : `
                        w-full justify-start gap-3 text-white hover:bg-slate-700
                        ${isActive ? 'bg-slate-700' : ''}
                        ${!isOpen ? 'lg:justify-center' : ''}
                      `}
                      onClick={() => {
                        navigate(item.path);
                        if (window.innerWidth < 1024) setIsOpen(false);
                      }}
                    >
                      <Icon className="h-5 w-5 flex-shrink-0" />
                      {isOpen && <span className="text-sm leading-tight break-words">{item.label}</span>}
                    </Button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="px-4 pb-4">
            {isOpen && user && (
              <div className="rounded-lg bg-slate-800 px-3 py-2 text-xs text-slate-200">
                Signed in as <span className="font-semibold">{user.username}</span>
              </div>
            )}
            {isOpen && user && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  logout();
                  navigate('/?year=' + activeYear, { replace: true });
                  if (window.innerWidth < 1024) setIsOpen(false);
                }}
                className="mt-3 w-full justify-start text-white hover:bg-slate-700"
              >
                Logout
              </Button>
            )}
          </div>

          {/* Toggle button for desktop */}
          <div className="hidden lg:flex p-4 border-t border-slate-700">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsOpen(!isOpen)}
              className="w-full text-white hover:bg-slate-700"
            >
              {isOpen ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
            </Button>
          </div>
        </div>
      </aside>
    </>
  );
}

function AppRoutes() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('year') !== String(activeYear)) {
      params.set('year', String(activeYear));
      navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { replace: true, state: location.state });
    }
  }, [location, navigate]);

  useEffect(() => {
    const suppressInstallPromptOutsideTeam = (event: Event) => {
      if (!window.location.pathname.startsWith('/team/')) event.preventDefault();
    };
    window.addEventListener('beforeinstallprompt', suppressInstallPromptOutsideTeam);
    return () => window.removeEventListener('beforeinstallprompt', suppressInstallPromptOutsideTeam);
  }, []);

  return (
    <Routes>
      <Route path="/login" element={<Navigate to={{ pathname: '/', search: location.search, hash: location.hash }} replace />} />
      <Route path="/shows-excel" element={<ShowExcelList />} />
      <Route path="/budget-actuals-editor" element={<ShowBudgetExpense editableActuals />} />
      <Route path="/team/:memberSlug/:sectionSlug?" element={<TeamMemberProfile />} />
      <Route path="/ticket-confirm/:token" element={<TicketBookingConfirm />} />
      <Route path="/ticket-approval/:token" element={<TicketApproval />} />
      <Route path="/show-application-confirm/:token" element={<ShowApplicationConfirm />} />
      <Route path="/show-application-finance/:token" element={<ShowApplicationFinance />} />

      <Route element={<AppLayout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/calendar" element={<ShowCalendar />} />
        <Route path="/shows" element={<ShowManagement />} />
        <Route path="/show-application" element={<ShowApplication />} />
        <Route path="/show/:id" element={<ShowDetail />} />
        <Route path="/orders" element={<OrdersAndSales />} />
        <Route path="/team" element={<TeamManagement />} />
        <Route path="/powerbi" element={<PowerBI />} />
        <Route path="/budget" element={<ShowBudgetExpense />} />
        <Route path="/show-team" element={<ShowTeamAssignments />} />
        <Route path="/finance" element={<Finance />} />
        <Route path="/finance-detail" element={<FinanceDetail />} />
        <Route path="/ticket_and_booking" element={<TicketAndBooking />} />
        <Route path="/process-templates" element={<Navigate to={'/?year=' + activeYear} replace />} />
        <Route path="/messages" element={<Navigate to={'/?year=' + activeYear} replace />} />

        <Route element={user?.role === 'admin' ? <Outlet /> : <AdminLogin />}>
          <Route path="/budget-setting" element={<BudgetSetting />} />
          <Route path="/admin" element={<AdminSettings />} />
          <Route path="/emailjs" element={<EmailJsSettings />} />
          <Route path="/schedule-dealer-mapping" element={<ScheduleDealerMappingPage />} />
        </Route>
      </Route>
    </Routes>
  );
}

function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(() => window.matchMedia('(min-width: 1024px)').matches);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      <Sidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />
      
      {/* Main content */}
      <div
        className={`
          transition-all duration-300 ease-in-out
          ${sidebarOpen ? 'lg:ml-64' : 'lg:ml-20'}
        `}
      >
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-gray-200 shadow-sm">
          <div className="flex items-center justify-between px-4 py-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="min-w-0 flex-1 lg:ml-0 ml-4">
              <h1 className="text-base sm:text-xl font-bold text-gray-900"><span className="sm:hidden">Show Manager</span><span className="hidden sm:inline">Caravan Show Management System</span></h1>
            </div>
            <ShowYearSwitch />
          </div>
        </header>

        {/* Page content */}
        <main className="p-3 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
