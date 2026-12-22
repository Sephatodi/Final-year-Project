import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Bell, User, LayoutDashboard, PawPrint, Activity,
  Store, BookOpen, Settings, RefreshCw, AlertTriangle,
  ArrowUpRight, PlusCircle, Stethoscope, Headphones,
  ChevronDown, TrendingUp, CheckCircle2, X, Syringe,
  Banknote, ShieldAlert, FileText, Lock, GraduationCap, Database,
  Camera, UploadCloud, Loader2, Wifi, WifiOff, Info, PhoneCall, Check,
  Filter, Tag, ShoppingCart, MapPin, Truck
} from 'lucide-react';
import Sidebar from '../components/layout/Sidebar';

const Market = () => {
  const navigate = useNavigate();

  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [searchTerm, setSearchTerm] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState('All Species');
  const [listingFilter, setListingFilter] = useState('All');
  const [listings, setListings] = useState([
    {
      id: 'MKT-001',
      title: 'Brahman Bull - Proven Breeder',
      species: 'Cattle',
      breed: 'Brahman',
      price: '45,000 P',
      location: 'Kweneng District',
      seller: 'John M. - Mogoditshane Farm',
      image: 'https://images.unsplash.com/photo-1552023238-c077cda6d64c?q=80&w=600&auto=format&fit=crop',
      status: 'Available',
      tagId: 'BW-201'
    },
    {
      id: 'MKT-002',
      title: 'Dairy Heifers (3)',
      species: 'Cattle',
      breed: 'Holstein',
      price: '18,000 P each',
      location: 'Gaborone',
      seller: 'Dairy Co-op Botswana',
      image: 'https://images.unsplash.com/photo-1575483733800-e6f732e98119?q=80&w=600&auto=format&fit=crop',
      status: 'Available',
      tagId: 'BW-305'
    },
    {
      id: 'MKT-003',
      title: 'Boer Goat Buck',
      species: 'Goat',
      breed: 'Boer',
      price: '3,500 P',
      location: 'Serowe',
      seller: 'T. Kebapetse',
      image: 'https://images.unsplash.com/photo-1577528634279-ae1725e7e3e4?q=80&w=600&auto=format&fit=crop',
      status: 'Available',
      tagId: 'BW-412'
    },
    {
      id: 'MKT-004',
      title: 'Dorper Sheep Ewes',
      species: 'Sheep',
      breed: 'Dorper',
      price: '2,200 P each',
      location: 'Jwaneng',
      seller: 'K. Moloi',
      image: 'https://images.unsplash.com/photo-1566615182204-aa99f25b652f?q=80&w=600&auto=format&fit=crop',
      status: 'Available',
      tagId: 'BW-518'
    },
    {
      id: 'MKT-005',
      title: 'Tswana Cattle Cow + Calf',
      species: 'Cattle',
      breed: 'Tswana',
      price: '28,000 P',
      location: 'Francistown',
      seller: 'S. Phiri',
      image: 'https://images.unsplash.com/photo-1518907698713-9d2570e6a249?q=80&w=600&auto=format&fit=crop',
      status: 'Available',
      tagId: 'BW-603'
    },
    {
      id: 'MKT-006',
      title: 'Goat Does (In Kid)',
      species: 'Goat',
      breed: 'Indigenous',
      price: '1,800 P each',
      location: 'Molepolole',
      seller: 'M. Tau',
      image: 'https://images.unsplash.com/photo-1516334592660-f084e199107b?q=80&w=600&auto=format&fit=crop',
      status: 'Available',
      tagId: 'BW-711'
    },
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

  const filteredListings = listings.filter(l =>
    l.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.seller.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.location.toLowerCase().includes(searchTerm.toLowerCase()) &&
    (speciesFilter === 'All Species' || l.species === speciesFilter)
  );

  const handleContact = (seller) => {
    navigate(`/tel:${seller.match(/[\+]?[0-9\s\-]+/)?.[0] || ''}`, { replace: true });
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
          <button
            onClick={() => navigate('/symptom-checker')}
            className="w-full flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors"
          >
            <Activity className="w-5 h-5" /> Health Checker
          </button>
          <Link to="/alerts" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
            <Bell className="w-5 h-5" /> Alerts
          </Link>
          <Link to="/market" className="flex items-center gap-3 px-4 py-3.5 bg-[#eafbf0] text-[#12ca49] font-bold rounded-xl transition-colors">
            <Store className="w-5 h-5" /> Market (Offline)
          </Link>
          <Link to="/knowledge-base" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
            <BookOpen className="w-5 h-5" /> Knowledge Base
          </Link>
          <Link to="/consultation-request" className="flex items-center gap-3 px-4 py-3.5 text-gray-500 hover:bg-gray-50 hover:text-gray-900 font-semibold rounded-xl transition-colors">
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
            <div className="w-full h-1.5 bg-gray-200 rounded-full mb-2 overflow-hidden">
               <div className="h-full bg-[#12ca49] w-[100%] rounded-full"></div>
            </div>
            <p className="text-xs text-green-600 font-bold">All records synced</p>
          </div>

          <Link to="/settings" className="flex items-center gap-3 px-4 py-3 text-gray-700 hover:bg-gray-50 font-bold rounded-xl transition-colors">
            <Settings className="w-5 h-5" /> Settings
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 ml-[280px] overflow-auto font-sans text-gray-800">
        <div className="p-8 max-w-6xl">
          {/* Header */}
          <header className="mb-10">
            <div>
              <h1 className="text-3xl font-extrabold text-[#111827] mb-1 tracking-tight">Farm Market</h1>
              <p className="text-gray-500 font-medium">Buy and sell livestock locally. Works fully offline — listings sync when you reconnect.</p>
            </div>
          </header>

          {/* Offline / Online Banner */}
          <div className={`mb-8 rounded-xl px-4 py-3 flex items-center gap-3 ${
            isOffline ? 'bg-amber-50 border border-amber-200 text-amber-800' : 'bg-green-50 border border-green-200 text-green-800'
          }`}>
            {isOffline ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
            <span className="text-sm font-medium">
              {isOffline ? 'Offline Mode - View cached listings, sync when online' : 'Online Mode - Live listings'}
            </span>
          </div>

          {/* Toolbar */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 mb-8 shadow-sm flex flex-col md:flex-row gap-4 items-end">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search listings by title, seller or location..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 focus:border-[#12ca49] focus:ring-1 focus:ring-[#12ca49] rounded-lg py-2 pl-9 pr-4 text-sm font-medium focus:outline-none"
              />
            </div>
            <div className="flex gap-2 w-full md:w-auto">
              <select
                value={speciesFilter}
                onChange={(e) => setSpeciesFilter(e.target.value)}
                className="border border-gray-200 text-gray-600 bg-white focus:outline-none font-bold text-sm px-4 py-2 rounded-lg shadow-sm"
              >
                <option value="All Species">All Species</option>
                <option value="Cattle">Cattle</option>
                <option value="Goat">Goat</option>
                <option value="Sheep">Sheep</option>
              </select>
              <button className="bg-[#12ca49] hover:bg-[#0ea83d] text-white font-bold text-sm px-4 py-2 rounded-lg transition shadow-sm flex items-center gap-2">
                <Tag className="w-4 h-4" /> List Animal
              </button>
            </div>
          </div>

          {/* Listings Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredListings.length === 0 ? (
              <div className="col-span-3 bg-white rounded-2xl border border-gray-200 p-16 text-center shadow-sm">
                <Store className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-bold text-gray-900 mb-2">No listings found</h3>
                <p className="text-gray-500">Try adjusting your search or filters.</p>
              </div>
            ) : (
              filteredListings.map((listing) => (
                <div key={listing.id} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col hover:shadow-md transition group">
                  <div className="relative h-48 overflow-hidden">
                    <img
                      src={listing.image}
                      alt={listing.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                    <div className="absolute top-3 left-3">
                      <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                        listing.status === 'Available' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {listing.status}
                      </span>
                    </div>
                    <button
                      onClick={() => navigate(`/market/${listing.id}`)}
                      className="absolute bottom-3 right-3 p-2 bg-white/90 backdrop-blur rounded-lg text-gray-600 hover:text-[#12ca49] transition"
                      aria-label="View listing details"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="p-5">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex-1">
                        <h3 className="font-bold text-gray-900 text-lg mb-1">{listing.title}</h3>
                        <p className="text-sm text-gray-500 flex items-center gap-1">
                          <Tag className="w-3 h-3" /> {listing.breed} &bull; Tag #{listing.tagId}
                        </p>
                        <p className="text-sm text-gray-500 flex items-center gap-1">
                          <MapPin className="w-3 h-3" /> {listing.location}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-xl font-extrabold text-[#12ca49] block">{listing.price}</span>
                        <span className="text-[10px] font-bold text-gray-400 uppercase">per unit</span>
                      </div>
                    </div>
                    <div className="mt-4 pt-4 border-t border-gray-100 flex justify-between items-center">
                      <span className="text-sm font-medium text-gray-600">{listing.seller}</span>
                      <button
                        onClick={() => handleContact(listing.seller)}
                        className="text-sm font-bold text-[#12ca49] hover:underline transition"
                      >
                        Contact Seller
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Empty / offline note */}
          {isOffline && filteredListings.length > 0 && (
            <div className="mt-6 bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800 flex items-center gap-3">
              <Info className="w-4 h-4" />
              <span>You are offline. Listings shown are cached locally. New listings will appear once you reconnect.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Market;
