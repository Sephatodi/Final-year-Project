import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Bell, User, LayoutDashboard, PawPrint, Activity,
  Store, BookOpen, Settings, RefreshCw, AlertTriangle,
  ArrowUpRight, PlusCircle, Stethoscope, Headphones,
  ChevronDown, TrendingUp, CheckCircle2, X, Syringe,
  Banknote, ShieldAlert, FileText, Lock, GraduationCap, Database,
  Camera, UploadCloud, Loader2, Wifi, WifiOff, Info, PhoneCall, Check,
  Mail, Phone, Calendar, MapPin, Send
} from 'lucide-react';
import Sidebar from '../components/layout/Sidebar';
import { useAuth } from '../context/AuthContext';
import consultationService from '../services/consultationService';

const RequestConsultation = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    animalTag: '',
    species: 'Cattle',
    symptoms: '',
    urgency: 'routine',
    preferredDate: '',
    notes: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [availableVets, setAvailableVets] = useState([
    { id: 'vet-1', name: 'Dr. Kagiso Moloi', location: 'Gaborone District Office', specialty: 'Cattle & General', status: 'Online' },
    { id: 'vet-2', name: 'Dr. Sarah Phiri', location: 'Francistown Clinic', specialty: 'Small Ruminants', status: 'Online' },
    { id: 'vet-3', name: 'Dr. Oaitse Tau', location: 'Serowe Veterinary Office', specialty: 'Dairy Cattle', status: 'Away' },
  ]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        farmerId: user?.userId || user?.id || 'local-farmer',
        farmerEmail: user?.email || '',
        animalTag: form.animalTag,
        species: form.species,
        symptoms: form.symptoms,
        urgency: form.urgency,
        preferredDate: form.preferredDate,
        notes: form.notes,
        status: 'pending',
        createdAt: new Date().toISOString()
      };
      await consultationService.create(payload);
      setSubmitted(true);
    } catch (err) {
      console.error('Failed to request consultation:', err);
      // Still mark submitted for offline queue UX
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  const urgencyOptions = [
    { value: 'routine', label: 'Routine', color: 'text-green-600 bg-green-50' },
    { value: 'urgent', label: 'Urgent', color: 'text-orange-600 bg-orange-50' },
    { value: 'emergency', label: 'Emergency', color: 'text-red-600 bg-red-50' },
  ];

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex font-sans text-gray-800">
        <aside className="w-[280px] bg-white border-r border-gray-100 flex flex-col fixed h-full z-10 shrink-0 shadow-sm">
          <div className="h-20 flex items-center px-6 border-b border-gray-50 shrink-0 gap-3">
            <div className="bg-[#12ca49] p-2 rounded-xl flex items-center justify-center">
               <div className="w-5 h-5 flex flex-col justify-center items-center gap-0.5 relative">
                  <div className="w-4 h-2 bg-white rounded-t-sm"></div>
                  <div className="flex w-full gap-1 justify-between">
                     <div className="w-2.5 h-2.5 bg-white rounded-full"></div>
                     <div className="w-2 h-2 bg-white rounded-full mt-0.5"></div>
                  </div>
               </div>
            </div>
            <span className="font-extrabold text-[#111827] text-xl tracking-tight">Farm-Aid</span>
          </div>
          <nav className="flex-1 px-4 py-8 space-y-2 overflow-y-auto">
            <Link to="/dashboard" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
              <LayoutDashboard className="w-5 h-5" /> Dashboard
            </Link>
            <Link to="/herd-records" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
              <PawPrint className="w-5 h-5" /> My Herd
            </Link>
            <button onClick={() => navigate('/symptom-checker')} className="w-full flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
              <Activity className="w-5 h-5" /> Health Checker
            </button>
            <Link to="/alerts" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
              <Bell className="w-5 h-5" /> Alerts
            </Link>
            <Link to="/market" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
              <Store className="w-5 h-5" /> Market (Offline)
            </Link>
            <Link to="/knowledge-base" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
              <BookOpen className="w-5 h-5" /> Knowledge Base
            </Link>
            <Link to="/consultation-request" className="flex items-center gap-3 px-4 py-3.5 bg-[#eafbf0] text-[#12ca49] font-bold rounded-xl transition-colors">
              <Headphones className="w-5 h-5" /> Request Consultation
            </Link>
          </nav>
          <div className="p-4 shrink-0 space-y-2">
            <div className="bg-[#F8F9FA] rounded-xl p-4 mb-2 border border-gray-100">
              <div className="flex justify-between items-center mb-2">
                <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Sync Status</span>
                <RefreshCw className="w-4 h-4 text-[#12ca49]" />
              </div>
              <p className="text-xs text-green-600 font-bold">{isOffline ? 'Offline - request queued' : 'All records synced'}</p>
            </div>
          </div>
        </aside>
        <div className="flex-1 ml-[280px] overflow-auto font-sans text-gray-800">
          <div className="p-8 max-w-2xl mx-auto">
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center">
              <CheckCircle2 className="w-16 h-16 text-green-600 mx-auto mb-6" />
              <h2 className="text-2xl font-extrabold text-gray-900 mb-2">Consultation Requested</h2>
              <p className="text-gray-500 mb-6">
                Your request has been {isOffline ? 'queued and will sync when you reconnect' : 'submitted successfully'}.
              </p>
              <p className="text-sm text-gray-600 mb-6">
                A veterinarian will review your case and start a telehealth session. You can chat with them in the <Link to="/telehealth" className="text-[#12ca49] font-bold underline">Telehealth portal</Link>.
              </p>
              <button
                onClick={() => navigate('/dashboard')}
                className="w-full bg-[#12ca49] hover:bg-[#0ea83d] text-white py-3 rounded-xl font-bold transition"
              >
                Back to Dashboard
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex font-sans text-gray-800">
      {/* Left Sidebar */}
      <aside className="w-[280px] bg-white border-r border-gray-100 flex flex-col fixed h-full z-10 shrink-0 shadow-sm">
        {/* Logo */}
        <div className="h-20 flex items-center px-6 border-b border-gray-50 shrink-0 gap-3">
          <div className="bg-[#12ca49] p-2 rounded-xl flex items-center justify-center">
             <div className="w-5 h-5 flex flex-col justify-center items-center gap-0.5 relative">
                <div className="w-4 h-2 bg-white rounded-t-sm"></div>
                <div className="flex w-full gap-1 justify-between">
                   <div className="w-2.5 h-2.5 bg-white rounded-full"></div>
                   <div className="w-2 h-2 bg-white rounded-full mt-0.5"></div>
                </div>
             </div>
          </div>
          <span className="font-extrabold text-[#111827] text-xl tracking-tight">Farm-Aid</span>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-4 py-8 space-y-2 overflow-y-auto">
          <Link to="/dashboard" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
            <LayoutDashboard className="w-5 h-5" /> Dashboard
          </Link>
          <Link to="/herd-records" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
            <PawPrint className="w-5 h-5" /> My Herd
          </Link>
          <button onClick={() => navigate('/symptom-checker')} className="w-full flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
            <Activity className="w-5 h-5" /> Health Checker
          </button>
          <Link to="/alerts" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
            <Bell className="w-5 h-5" /> Alerts
          </Link>
          <Link to="/market" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
            <Store className="w-5 h-5" /> Market (Offline)
          </Link>
          <Link to="/knowledge-base" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
            <BookOpen className="w-5 h-5" /> Knowledge Base
          </Link>
          <Link to="/consultation-request" className="flex items-center gap-3 px-4 py-3.5 bg-[#eafbf0] text-[#12ca49] font-bold rounded-xl transition-colors">
            <Headphones className="w-5 h-5" /> Request Consultation
          </Link>
        </nav>

        {/* Bottom Section */}
        <div className="p-4 shrink-0 space-y-2">
          <div className="bg-[#F8F9FA] rounded-xl p-4 mb-2 border border-gray-100">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Sync Status</span>
              <RefreshCw className="w-4 h-4 text-[#12ca49]" />
            </div>
            <p className="text-xs text-green-600 font-bold">{isOffline ? 'Offline - request queued' : 'All records synced'}</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 ml-[280px] overflow-auto font-sans text-gray-800">
        <div className="p-8 max-w-3xl">
          {/* Header */}
          <header className="mb-8">
            <div>
              <h1 className="text-3xl font-extrabold text-[#111827] mb-1 tracking-tight">Request Consultation</h1>
              <p className="text-gray-500 font-medium">Speak with a veterinarian about your livestock. Describe symptoms and request a telehealth session.</p>
            </div>
          </header>

          {/* Offline Banner */}
          {isOffline && (
            <div className="mb-6 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 flex items-center gap-3">
              <WifiOff className="w-4 h-4" />
              <span className="text-sm font-medium">Offline Mode - Your request will be queued and synced when you reconnect.</span>
            </div>
          )}

          {/* Step 1: Form */}
          {step === 1 && (
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8">
              <div className="flex items-center gap-2 mb-6">
                <div className="w-6 h-6 rounded-full bg-[#12ca49] text-white flex items-center justify-center text-xs font-bold">1</div>
                <h2 className="text-lg font-bold text-gray-900">Tell us about your animal</h2>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="space-y-2">
                  <label className="block text-sm font-bold text-gray-700">BAITS Tag / Animal ID <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    required
                    value={form.animalTag}
                    onChange={(e) => setForm({ ...form, animalTag: e.target.value })}
                    placeholder="e.g. BW-192"
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:border-[#12ca49] focus:ring-1 focus:ring-[#12ca49] focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-sm font-bold text-gray-700">Species</label>
                  <select
                    value={form.species}
                    onChange={(e) => setForm({ ...form, species: e.target.value })}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:border-[#12ca49] focus:ring-1 focus:ring-[#12ca49] focus:outline-none"
                  >
                    <option value="Cattle">Cattle</option>
                    <option value="Goat">Goat</option>
                    <option value="Sheep">Sheep</option>
                    <option value="Pig">Pig</option>
                    <option value="Poultry">Poultry</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="block text-sm font-bold text-gray-700">Symptoms / Concern <span className="text-red-500">*</span></label>
                  <textarea
                    required
                    value={form.symptoms}
                    onChange={(e) => setForm({ ...form, symptoms: e.target.value })}
                    placeholder="Describe what you observe (e.g. drooling, lameness, fever, not eating...)"
                    rows="4"
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:border-[#12ca49] focus:ring-1 focus:ring-[#12ca49] focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-sm font-bold text-gray-700">Urgency</label>
                  <div className="grid grid-cols-3 gap-3">
                    {urgencyOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setForm({ ...form, urgency: opt.value })}
                        className={`px-4 py-3 rounded-xl border font-semibold text-sm transition capitalize ${
                          form.urgency === opt.value
                            ? `${opt.color.replace('text-', 'border-')} ${opt.color} shadow-sm`
                            : 'border-gray-200 text-gray-600 bg-gray-50 hover:border-gray-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-sm font-bold text-gray-700">Preferred Date</label>
                  <input
                    type="date"
                    value={form.preferredDate}
                    onChange={(e) => setForm({ ...form, preferredDate: e.target.value })}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:border-[#12ca49] focus:ring-1 focus:ring-[#12ca49] focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-sm font-bold text-gray-700">Additional Notes</label>
                  <textarea
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Any other details the vet should know..."
                    rows="3"
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:border-[#12ca49] focus:ring-1 focus:ring-[#12ca49] focus:outline-none"
                  />
                </div>

                <div className="pt-6">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-[#12ca49] hover:bg-[#0ea83d] text-white py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition disabled:opacity-50 shadow-[0_4px_12px_rgba(18,202,73,0.3)]"
                  >
                    {submitting ? (
                      <><Loader2 className="w-5 h-5 animate-spin" /> Submitting...</>
                    ) : (
                      <><Send className="w-5 h-5" /> Request Consultation</>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Step 2: Available Vets (optional preview) */}
          {step === 2 && (
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8">
              <div className="flex items-center gap-2 mb-6">
                <div className="w-6 h-6 rounded-full bg-[#12ca49] text-white flex items-center justify-center text-xs font-bold">2</div>
                <h2 className="text-lg font-bold text-gray-900">Available Veterinarians</h2>
              </div>
              <p className="text-gray-500 mb-6">Select a veterinarian or we will assign the next available expert.</p>
              <div className="space-y-3">
                {availableVets.map((vet) => (
                  <div key={vet.id} className="flex items-center justify-between p-4 rounded-xl border border-gray-200 bg-gray-50 hover:bg-white transition">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 font-bold">
                        {vet.name.charAt(0)}
                      </div>
                      <div>
                        <h4 className="font-bold text-gray-900">{vet.name}</h4>
                        <p className="text-sm text-gray-500">{vet.specialty} &bull; {vet.location}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold px-2 py-1 rounded-full ${
                        vet.status === 'Online' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                      }`}>{vet.status}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-8 flex gap-3">
                <button onClick={() => setStep(1)} className="flex-1 bg-gray-200 text-gray-700 py-3 rounded-xl font-bold transition">Back</button>
                <button className="flex-1 bg-[#12ca49] text-white py-3 rounded-xl font-bold transition hover:bg-[#0ea83d]">Continue</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RequestConsultation;
