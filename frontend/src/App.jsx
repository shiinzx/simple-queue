import { useState, useEffect, useRef } from 'react';
import './App.css';

// Base API URL configuration
const API_BASE = 'http://localhost:8000/api';

function App() {
  // Navigation & UI state
  const [activeTab, setActiveTab] = useState('dashboard');
  const [theme, setTheme] = useState('dark');
  const [alerts, setAlerts] = useState([]);

  // Data State
  const [services, setServices] = useState([]);
  const [waitingTickets, setWaitingTickets] = useState([]);
  const [countersInfo, setCountersInfo] = useState([]);
  const [lastCalledTicket, setLastCalledTicket] = useState(null);
  const [isApiWorking, setIsApiWorking] = useState(true);

  // Kiosk View State
  const [printedTicket, setPrintedTicket] = useState(null);
  const [isPrinting, setIsPrinting] = useState(false);

  // Officer Terminal State
  const [selectedCounter, setSelectedCounter] = useState('1');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [isOfficerConfigured, setIsOfficerConfigured] = useState(false);
  const [currentServingTicket, setCurrentServingTicket] = useState(null);

  // Announcement Tracking
  const announcedTicketIds = useRef(new Set());

  // Toast alert helper
  const addAlert = (message, type = 'success') => {
    const id = Date.now() + Math.random();
    setAlerts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setAlerts((prev) => prev.filter((a) => a.id !== id));
    }, 4000);
  };

  // Safe API Fetching with mock fallback
  const apiFetch = async (endpoint, options = {}) => {
    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...options.headers,
        },
        ...options,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || 'API request failed');
      }

      setIsApiWorking(true);
      return await response.json();
    } catch (error) {
      console.warn('API Error, falling back to mock behavior:', error.message);
      setIsApiWorking(false);
      return handleMockRequest(endpoint, options);
    }
  };

  // Mock database for offline/fallback mode
  const getMockState = () => {
    let mockData = localStorage.getItem('mock_queue_db');
    if (!mockData) {
      const initial = {
        services: [
          { id: 1, name: 'Customer Service', prefix: 'CS', description: 'Layanan Pelanggan & Informasi', waiting_count: 0, last_ticket_number: null },
          { id: 2, name: 'Teller / Kasir', prefix: 'T', description: 'Setor & Tarik Tunai, Pembayaran Mandiri', waiting_count: 0, last_ticket_number: null },
          { id: 3, name: 'Pembayaran / Billing', prefix: 'B', description: 'Pembayaran Tagihan & Konfirmasi', waiting_count: 0, last_ticket_number: null }
        ],
        tickets: [],
        counters: []
      };
      localStorage.setItem('mock_queue_db', JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(mockData);
  };

  const saveMockState = (state) => {
    localStorage.setItem('mock_queue_db', JSON.stringify(state));
  };

  const handleMockRequest = (endpoint, options) => {
    const state = getMockState();
    const nowStr = new Date().toISOString();

    // GET /services
    if (endpoint === '/services' && (!options.method || options.method === 'GET')) {
      const updated = state.services.map(s => {
        const waitCount = state.tickets.filter(t => t.service_type_id === s.id && t.status === 'waiting').length;
        const lastT = state.tickets.filter(t => t.service_type_id === s.id).sort((a,b) => b.number - a.number)[0];
        return {
          ...s,
          waiting_count: waitCount,
          last_ticket_number: lastT ? lastT.ticket_number : null
        };
      });
      return updated;
    }

    // GET /tickets/waiting?service_type_id=X
    if (endpoint.startsWith('/tickets/waiting') && (!options.method || options.method === 'GET')) {
      const url = new URL(`http://localhost${endpoint}`);
      const serviceId = parseInt(url.searchParams.get('service_type_id'));
      return state.tickets
        .filter(t => t.service_type_id === serviceId && t.status === 'waiting')
        .sort((a,b) => a.number - b.number);
    }

    // POST /tickets
    if (endpoint === '/tickets' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      const service = state.services.find(s => s.id === parseInt(body.service_type_id));
      const todayTickets = state.tickets.filter(t => t.service_type_id === service.id);
      const nextNum = todayTickets.length > 0 ? Math.max(...todayTickets.map(t => t.number)) + 1 : 1;
      const ticketNumber = `${service.prefix}-${String(nextNum).padStart(3, '0')}`;

      const newTicket = {
        id: Date.now(),
        service_type_id: service.id,
        number: nextNum,
        ticket_number: ticketNumber,
        status: 'waiting',
        is_calling: false,
        called_at: null,
        completed_at: null,
        service_type: service,
        created_at: nowStr,
        updated_at: nowStr
      };

      state.tickets.push(newTicket);
      saveMockState(state);
      return { message: 'Tiket berhasil dibuat (Offline Mode)', ticket: newTicket };
    }

    // GET /tickets/display
    if (endpoint === '/tickets/display' && (!options.method || options.method === 'GET')) {
      const servingTickets = state.tickets
        .filter(t => t.counter_number !== null && ['calling', 'serving'].includes(t.status))
        .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

      // Get unique counters
      const uniqueCounters = [];
      const seenCounters = new Set();
      for (const t of servingTickets) {
        if (!seenCounters.has(t.counter_number)) {
          seenCounters.add(t.counter_number);
          uniqueCounters.push(t);
        }
      }

      const lastCalled = state.tickets
        .filter(t => t.called_at !== null && ['calling', 'serving'].includes(t.status))
        .sort((a,b) => new Date(b.called_at) - new Date(a.called_at))[0] || null;

      return {
        counters: uniqueCounters,
        last_called: lastCalled
      };
    }

    // GET /tickets/active-calls
    if (endpoint === '/tickets/active-calls' && (!options.method || options.method === 'GET')) {
      return state.tickets.filter(t => t.is_calling === true).sort((a,b) => new Date(a.called_at) - new Date(b.called_at));
    }

    // POST /tickets/{id}/called-success
    if (endpoint.includes('/called-success') && options.method === 'POST') {
      const parts = endpoint.split('/');
      const id = parseInt(parts[2]);
      const ticket = state.tickets.find(t => t.id === id);
      if (ticket) {
        ticket.is_calling = false;
        ticket.status = 'serving';
        ticket.updated_at = nowStr;
        saveMockState(state);
      }
      return { message: 'Panggilan diproses (Offline Mode)', ticket };
    }

    // POST /counters/call-next
    if (endpoint === '/counters/call-next' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      const serviceId = parseInt(body.service_type_id);
      const counterNum = parseInt(body.counter_number);

      // Complete current serving ticket for this counter
      state.tickets.forEach(t => {
        if (t.counter_number === counterNum && ['calling', 'serving'].includes(t.status)) {
          t.status = 'completed';
          t.is_calling = false;
          t.completed_at = nowStr;
          t.updated_at = nowStr;
        }
      });

      // Find next waiting
      const nextTicket = state.tickets
        .filter(t => t.service_type_id === serviceId && t.status === 'waiting')
        .sort((a, b) => a.number - b.number)[0];

      if (!nextTicket) {
        throw new Error('Antrean kosong untuk layanan ini.');
      }

      nextTicket.status = 'calling';
      nextTicket.counter_number = counterNum;
      nextTicket.is_calling = true;
      nextTicket.called_at = nowStr;
      nextTicket.updated_at = nowStr;

      // Load relationship mock
      nextTicket.service_type = state.services.find(s => s.id === serviceId);

      saveMockState(state);
      return { message: 'Memanggil antrean berikutnya (Offline Mode)', ticket: nextTicket };
    }

    // POST /tickets/{id}/recall
    if (endpoint.includes('/recall') && options.method === 'POST') {
      const id = parseInt(endpoint.split('/')[2]);
      const ticket = state.tickets.find(t => t.id === id);
      if (ticket) {
        ticket.status = 'calling';
        ticket.is_calling = true;
        ticket.called_at = nowStr;
        ticket.updated_at = nowStr;
        saveMockState(state);
      }
      return { message: 'Memanggil ulang tiket (Offline Mode)', ticket };
    }

    // POST /tickets/{id}/complete
    if (endpoint.includes('/complete') && options.method === 'POST') {
      const id = parseInt(endpoint.split('/')[2]);
      const ticket = state.tickets.find(t => t.id === id);
      if (ticket) {
        ticket.status = 'completed';
        ticket.is_calling = false;
        ticket.completed_at = nowStr;
        ticket.updated_at = nowStr;
        saveMockState(state);
      }
      return { message: 'Layanan selesai (Offline Mode)', ticket };
    }

    // POST /tickets/{id}/skip
    if (endpoint.includes('/skip') && options.method === 'POST') {
      const id = parseInt(endpoint.split('/')[2]);
      const ticket = state.tickets.find(t => t.id === id);
      if (ticket) {
        ticket.status = 'skipped';
        ticket.is_calling = false;
        ticket.updated_at = nowStr;
        saveMockState(state);
      }
      return { message: 'Tiket dilewati (Offline Mode)', ticket };
    }

    // POST /tickets/reset
    if (endpoint === '/tickets/reset' && options.method === 'POST') {
      state.tickets = [];
      saveMockState(state);
      return { message: 'Sistem antrean berhasil di-reset (Offline Mode)' };
    }

    return null;
  };

  // Toggle Dark/Light Mode
  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
  }, [theme]);

  // Load services list initially
  const loadServices = async () => {
    const data = await apiFetch('/services');
    if (data) {
      setServices(data);
      if (selectedServiceId === '' && data.length > 0) {
        setSelectedServiceId(data[0].id.toString());
      }
    }
  };

  useEffect(() => {
    loadServices();
    // Poll services list every 5 seconds to keep waiting count fresh
    const interval = setInterval(loadServices, 5000);
    return () => clearInterval(interval);
  }, [selectedServiceId]);

  // Polling for Display View
  useEffect(() => {
    if (activeTab !== 'display') return;

    const fetchDisplayData = async () => {
      const data = await apiFetch('/tickets/display');
      if (data) {
        setCountersInfo(data.counters);
        setLastCalledTicket(data.last_called);
      }
    };

    fetchDisplayData();
    const interval = setInterval(fetchDisplayData, 2000);
    return () => clearInterval(interval);
  }, [activeTab]);

  // Dynamic Audio & Speech Synthesis Engine
  const playChime = (callback) => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioContext();

      const playTone = (freq, startTime, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(0.3, startTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      const now = ctx.currentTime;
      // Electronic chime: E5 (659.25 Hz) then A5 (880 Hz)
      playTone(659.25, now, 0.6);
      playTone(880, now + 0.3, 0.8);

      setTimeout(callback, 1100);
    } catch (e) {
      console.error('Audio chime error:', e);
      callback();
    }
  };

  const speakTicketAnnouncement = (ticketNumber, counterNumber) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel(); // Cancel current voice calls

      // CS-001 -> C S kosong kosong satu
      // Parse prefix letters
      const prefix = ticketNumber.split('-')[0];
      const numberPart = ticketNumber.split('-')[1];

      const cleanPrefix = prefix.split('').join(' ');
      const cleanNumber = numberPart
        .split('')
        .map((digit) => {
          if (digit === '0') return 'kosong';
          return digit;
        })
        .join(' ');

      const spokenText = `Nomor antrean, ${cleanPrefix}, ${cleanNumber}, silakan menuju ke loket, ${counterNumber}`;
      const utterance = new SpeechSynthesisUtterance(spokenText);
      
      utterance.lang = 'id-ID';
      utterance.rate = 0.85; // Natural speed
      utterance.pitch = 1.0;

      // Find an Indonesian voice if available
      const voices = window.speechSynthesis.getVoices();
      const indonesianVoice = voices.find((v) => v.lang.includes('id') || v.lang.includes('ID'));
      if (indonesianVoice) {
        utterance.voice = indonesianVoice;
      }

      playChime(() => {
        window.speechSynthesis.speak(utterance);
      });
    } else {
      console.warn('Speech synthesis not supported in this browser.');
    }
  };

  // Poll active calls for Public Display
  useEffect(() => {
    if (activeTab !== 'display') return;

    const handleActiveCalls = async () => {
      const activeCalls = await apiFetch('/tickets/active-calls');
      if (activeCalls && activeCalls.length > 0) {
        const nextCall = activeCalls[0];
        
        // Check if we already announced this exact ticket_id in this browser session
        if (!announcedTicketIds.current.has(nextCall.id)) {
          announcedTicketIds.current.add(nextCall.id);
          
          // Trigger audio & voice chime
          speakTicketAnnouncement(nextCall.ticket_number, nextCall.counter_number);
          
          // Notify backend that speech has started
          await apiFetch(`/tickets/${nextCall.id}/called-success`, { method: 'POST' });
        }
      }
    };

    const interval = setInterval(handleActiveCalls, 1500);
    return () => clearInterval(interval);
  }, [activeTab]);

  // Kiosk: Create a new ticket
  const handlePrintTicket = async (serviceId) => {
    if (isPrinting) return;
    setIsPrinting(true);
    
    const res = await apiFetch('/tickets', {
      method: 'POST',
      body: JSON.stringify({ service_type_id: serviceId }),
    });

    if (res && res.ticket) {
      setPrintedTicket(res.ticket);
      addAlert(`Tiket ${res.ticket.ticket_number} dicetak!`, 'success');
      loadServices(); // reload counters
    } else {
      addAlert('Gagal membuat tiket.', 'danger');
    }
    
    setIsPrinting(false);
  };

  // Officer: Polling for waiting tickets
  useEffect(() => {
    if (activeTab !== 'officer' || !isOfficerConfigured) return;

    const fetchWaiting = async () => {
      const data = await apiFetch(`/tickets/waiting?service_type_id=${selectedServiceId}`);
      if (data) {
        setWaitingTickets(data);
      }
    };

    fetchWaiting();
    const interval = setInterval(fetchWaiting, 2000);
    return () => clearInterval(interval);
  }, [activeTab, isOfficerConfigured, selectedServiceId]);

  // Officer Action: Next Ticket
  const handleCallNext = async () => {
    try {
      const res = await apiFetch('/counters/call-next', {
        method: 'POST',
        body: JSON.stringify({
          counter_number: selectedCounter,
          service_type_id: selectedServiceId
        })
      });

      if (res && res.ticket) {
        setCurrentServingTicket(res.ticket);
        addAlert(`Memanggil tiket ${res.ticket.ticket_number}`, 'success');
      }
    } catch (e) {
      addAlert('Tidak ada antrean menunggu.', 'warning');
      setCurrentServingTicket(null);
    }
  };

  // Officer Action: Recall
  const handleRecall = async () => {
    if (!currentServingTicket) return;
    const res = await apiFetch(`/tickets/${currentServingTicket.id}/recall`, { method: 'POST' });
    if (res && res.ticket) {
      addAlert(`Panggil ulang ${res.ticket.ticket_number}`, 'success');
    }
  };

  // Officer Action: Complete
  const handleComplete = async () => {
    if (!currentServingTicket) return;
    const res = await apiFetch(`/tickets/${currentServingTicket.id}/complete`, { method: 'POST' });
    if (res) {
      addAlert(`Layanan ${currentServingTicket.ticket_number} selesai`, 'success');
      setCurrentServingTicket(null);
    }
  };

  // Officer Action: Skip
  const handleSkip = async () => {
    if (!currentServingTicket) return;
    const res = await apiFetch(`/tickets/${currentServingTicket.id}/skip`, { method: 'POST' });
    if (res) {
      addAlert(`Layanan ${currentServingTicket.ticket_number} dilewati`, 'warning');
      setCurrentServingTicket(null);
    }
  };

  // Reset System Queue
  const handleResetSystem = async () => {
    if (window.confirm('Apakah Anda yakin ingin me-reset semua antrean di database?')) {
      const res = await apiFetch('/tickets/reset', { method: 'POST' });
      if (res) {
        addAlert('Sistem antrean berhasil di-reset!', 'success');
        setCurrentServingTicket(null);
        setWaitingTickets([]);
        loadServices();
      }
    }
  };

  const selectedServiceObj = services.find(s => s.id === parseInt(selectedServiceId));

  return (
    <>
      {/* Alert toast notifications */}
      <div className="alert-banner">
        {alerts.map((alert) => (
          <div key={alert.id} className={`alert-item alert-${alert.type}`}>
            <span>{alert.message}</span>
          </div>
        ))}
        {!isApiWorking && (
          <div className="alert-item alert-warning">
            <span>⚠️ Mode Offline (Backend tidak aktif)</span>
          </div>
        )}
      </div>

      {/* Header section */}
      <header>
        <div className="logo-section">
          <div className="logo-icon">Q</div>
          <div className="logo-text">
            <h1>AntreanQ</h1>
            <p>Smart Queue Management System</p>
          </div>
        </div>

        <nav>
          <button 
            className={`nav-tab ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            Dashboard
          </button>
          <button 
            className={`nav-tab ${activeTab === 'kiosk' ? 'active' : ''}`}
            onClick={() => setActiveTab('kiosk')}
          >
            📍 Kiosk Tiket
          </button>
          <button 
            className={`nav-tab ${activeTab === 'officer' ? 'active' : ''}`}
            onClick={() => setActiveTab('officer')}
          >
            💼 Terminal Petugas
          </button>
          <button 
            className={`nav-tab ${activeTab === 'display' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('display');
              // Request user interaction to enable audio context in browser
              addAlert('Silakan klik di mana saja untuk mengaktifkan Suara Panggilan!', 'info');
            }}
          >
            🖥️ Layar Utama
          </button>
        </nav>

        <button 
          className="theme-toggle"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
        </button>
      </header>

      {/* Main content area */}
      <main>
        {/* TAB 1: PORTAL DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div>
            <div style={{ textAlign: 'center', margin: '40px 0' }}>
              <h2 style={{ fontSize: '36px', fontWeight: '800', marginBottom: '12px' }}>
                Sistem Pengelolaan Antrean Pintar
              </h2>
              <p style={{ color: 'var(--text-muted)', maxWidth: '600px', margin: '0 auto' }}>
                Aplikasi antrean modern terintegrasi dengan backend Laravel, SQLite, 
                serta dilengkapi voice announcer otomatis menggunakan Speech Synthesis API browser.
              </p>
            </div>

            <div className="dashboard-grid">
              <div className="glass-card feature-card" onClick={() => setActiveTab('kiosk')}>
                <div className="feature-icon">📍</div>
                <h3>Kiosk Tiket Mandiri</h3>
                <p>Mesin cetak tiket antrean pelanggan. Dilengkapi simulasi struk cetak fisik.</p>
              </div>

              <div className="glass-card feature-card" onClick={() => setActiveTab('officer')}>
                <div className="feature-icon">💼</div>
                <h3>Terminal Loket Petugas</h3>
                <p>Dashboard kontrol panggilan petugas loket. Lakukan panggilan, recall, selesaikan, atau lewati antrean.</p>
              </div>

              <div className="glass-card feature-card" onClick={() => {
                setActiveTab('display');
                addAlert('Klik layar untuk mengaktifkan Audio Chime!', 'info');
              }}>
                <div className="feature-icon">🖥️</div>
                <h3>Layar Pengumuman Utama</h3>
                <p>Layar tunggu display publik dengan visual informatif, chime suara, dan Text-To-Speech Indonesia.</p>
              </div>
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: '40px' }}>
              <button className="btn btn-secondary" onClick={handleResetSystem}>
                🔄 Reset Semua Database Antrean
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: TICKET KIOSK */}
        {activeTab === 'kiosk' && (
          <div className="kiosk-container">
            <div className="kiosk-title">
              <h2>Ambil Nomor Antrean</h2>
              <p>Pilih jenis layanan di bawah ini untuk mencetak nomor antrean Anda</p>
            </div>

            <div className="kiosk-grid">
              {services.map((service) => (
                <div key={service.id} className="glass-card service-card">
                  <div>
                    <div className="service-badge">{service.prefix}</div>
                    <h3>{service.name}</h3>
                    <p>{service.description}</p>
                  </div>
                  <div>
                    <div className="service-info">
                      <span>Menunggu: <strong>{service.waiting_count} orang</strong></span>
                      <span>Terakhir: <strong>{service.last_ticket_number || '-'}</strong></span>
                    </div>
                    <button 
                      className="btn btn-primary" 
                      style={{ width: '100%' }}
                      disabled={isPrinting}
                      onClick={() => handlePrintTicket(service.id)}
                    >
                      {isPrinting ? 'Mencetak...' : 'Ambil Antrean'}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Print Modal Receipt */}
            {printedTicket && (
              <div className="modal-overlay" onClick={() => setPrintedTicket(null)}>
                <div className="ticket-receipt" onClick={(e) => e.stopPropagation()}>
                  <div className="receipt-header">
                    <h3>AntreanQ Kiosk</h3>
                    <p>Maju Bersama Sejahtera</p>
                  </div>
                  <div className="receipt-divider"></div>
                  <div className="receipt-service">{printedTicket.serviceType?.name || 'Layanan'}</div>
                  <div className="receipt-number">{printedTicket.ticket_number}</div>
                  <div className="receipt-divider"></div>
                  <div className="receipt-time">
                    Waktu: {new Date(printedTicket.created_at).toLocaleString('id-ID')}
                  </div>
                  <div className="receipt-footer">
                    Silakan tunggu nomor Anda dipanggil
                  </div>
                  <button 
                    className="btn btn-primary receipt-close-btn"
                    onClick={() => setPrintedTicket(null)}
                  >
                    Tutup & Ambil Struk
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: OFFICER TERMINAL */}
        {activeTab === 'officer' && (
          <div className="officer-container">
            {!isOfficerConfigured ? (
              <div className="glass-card setup-form">
                <h3 style={{ marginBottom: '20px', fontWeight: '800' }}>Konfigurasi Terminal Loket</h3>
                <div className="form-group">
                  <label>Pilih Nomor Loket</label>
                  <select 
                    value={selectedCounter} 
                    onChange={(e) => setSelectedCounter(e.target.value)}
                  >
                    <option value="1">Loket 1</option>
                    <option value="2">Loket 2</option>
                    <option value="3">Loket 3</option>
                    <option value="4">Loket 4</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Pilih Bidang Layanan</label>
                  <select 
                    value={selectedServiceId} 
                    onChange={(e) => setSelectedServiceId(e.target.value)}
                  >
                    {services.map(s => (
                      <option key={s.id} value={s.id}>{s.prefix} - {s.name}</option>
                    ))}
                  </select>
                </div>
                <button 
                  className="btn btn-primary" 
                  style={{ width: '100%' }}
                  onClick={() => setIsOfficerConfigured(true)}
                >
                  Masuk ke Dashboard Loket
                </button>
              </div>
            ) : (
              <div className="officer-layout">
                {/* Left control panel */}
                <div className="active-terminal-card">
                  <div className="glass-card">
                    <div className="terminal-header">
                      <div className="terminal-info">
                        <h3>Loket {selectedCounter}</h3>
                        <p>Layanan: {selectedServiceObj?.name}</p>
                      </div>
                      <button 
                        className="btn btn-secondary" 
                        style={{ padding: '6px 12px', fontSize: '12px' }}
                        onClick={() => {
                          setIsOfficerConfigured(false);
                          setCurrentServingTicket(null);
                        }}
                      >
                        ⚙️ Keluar
                      </button>
                    </div>

                    <div style={{ margin: '24px 0' }}>
                      <div className="serving-panel">
                        <div className="serving-label">Melayani Antrean</div>
                        {currentServingTicket ? (
                          <>
                            <div className="serving-number">{currentServingTicket.ticket_number}</div>
                            <div className={`serving-status ${currentServingTicket.status === 'calling' ? 'calling' : 'serving'}`}>
                              {currentServingTicket.status === 'calling' ? '📢 MEMANGGIL...' : '🟢 SEDANG MELAYANI'}
                            </div>
                          </>
                        ) : (
                          <div className="serving-number empty">KOSONG</div>
                        )}
                      </div>
                    </div>

                    <div className="control-buttons">
                      <button 
                        className="btn btn-primary"
                        onClick={handleCallNext}
                      >
                        🔔 Panggil Berikutnya (Next)
                      </button>
                      <button 
                        className="btn btn-warning"
                        disabled={!currentServingTicket}
                        onClick={handleRecall}
                      >
                        📢 Panggil Ulang (Recall)
                      </button>
                      <button 
                        className="btn btn-success"
                        disabled={!currentServingTicket}
                        onClick={handleComplete}
                      >
                        ✅ Selesai (Complete)
                      </button>
                      <button 
                        className="btn btn-danger"
                        disabled={!currentServingTicket}
                        onClick={handleSkip}
                      >
                        ✖️ Lewati (Skip)
                      </button>
                    </div>
                  </div>

                  <div className="stats-grid">
                    <div className="glass-card stat-box">
                      <div className="stat-label">Menunggu di Antrean</div>
                      <div className="stat-value">{waitingTickets.length}</div>
                    </div>
                    <div className="glass-card stat-box">
                      <div className="stat-label">Kode Layanan</div>
                      <div className="stat-value">{selectedServiceObj?.prefix}</div>
                    </div>
                  </div>
                </div>

                {/* Right queue waiting list */}
                <div className="glass-card">
                  <div className="list-section-header">
                    <h4>Antrean Menunggu</h4>
                    <span className="list-count">{waitingTickets.length} Tiket</span>
                  </div>
                  
                  <div className="waiting-list">
                    {waitingTickets.length === 0 ? (
                      <div className="no-data">Belum ada antrean menunggu saat ini.</div>
                    ) : (
                      waitingTickets.map((t) => (
                        <div key={t.id} className="waiting-item">
                          <span className="waiting-number">{t.ticket_number}</span>
                          <span className="waiting-time">
                            {new Date(t.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="danger-zone">
                    <button className="btn btn-secondary" style={{ width: '100%', borderColor: 'rgba(239, 68, 68, 0.3)' }} onClick={handleResetSystem}>
                      ⚠️ Reset Database Antrean
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PUBLIC DISPLAY */}
        {activeTab === 'display' && (
          <div className="display-container" onClick={() => {
            // Unmute browser audio engine on user click interaction
            const dummy = new AudioContext();
            dummy.resume();
          }}>
            <div className="display-layout">
              {/* Left Highlight called */}
              <div className="display-left">
                <div className={`active-call-card ${lastCalledTicket && lastCalledTicket.is_calling ? 'calling' : ''}`}>
                  <div className="active-call-label">Panggilan Aktif</div>
                  <div className="active-call-number">
                    {lastCalledTicket ? lastCalledTicket.ticket_number : '---'}
                  </div>
                  {lastCalledTicket ? (
                    <div className="active-call-subtext">
                      Silakan ke <strong>LOKET {lastCalledTicket.counter_number}</strong>
                    </div>
                  ) : (
                    <div className="active-call-subtext">
                      Silakan mengambil antrean
                    </div>
                  )}
                </div>
              </div>

              {/* Right Counter Grid */}
              <div className="glass-card" style={{ display: 'flex', flexDirection: 'column' }}>
                <h3 style={{ fontSize: '20px', fontWeight: '800', marginBottom: '24px', borderBottom: '1px solid var(--border-glass)', paddingBottom: '12px' }}>
                  Daftar Loket Layanan
                </h3>
                
                <div className="counters-grid">
                  {[1, 2, 3, 4].map((num) => {
                    const activeTicket = countersInfo.find(c => c.counter_number === num);
                    return (
                      <div key={num} className="glass-card counter-card" style={{
                        borderColor: activeTicket && activeTicket.is_calling ? 'var(--accent)' : 'var(--border-glass)'
                      }}>
                        <div className="counter-label">LOKET {num}</div>
                        <div className="counter-ticket" style={{
                          color: activeTicket ? 'var(--text-primary)' : 'var(--text-muted)'
                        }}>
                          {activeTicket ? activeTicket.ticket_number : 'OFFLINE'}
                        </div>
                        {activeTicket ? (
                          <span className="counter-status serving">SERVING</span>
                        ) : (
                          <span className="counter-status offline">STANDBY</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom running text ticker */}
            <div className="ticker-container">
              <span className="ticker-label">INFO</span>
              <div className="ticker-text-wrapper">
                <span className="ticker-text">
                  Selamat Datang di Layanan Publik Terpadu. Silakan mengantre dengan tertib. Budayakan antre untuk kenyamanan bersama. ••• Jaga barang bawaan Anda selama berada di ruang tunggu. ••• AntreanQ, sistem pengelolaan antrean pintar yang premium dan efisien.
                </span>
              </div>
            </div>
          </div>
        )}
      </main>
    </>
  );
}

export default App;
