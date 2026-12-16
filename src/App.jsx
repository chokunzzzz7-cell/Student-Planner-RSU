import { useGoogleLogin } from '@react-oauth/google';
import { useState, useEffect } from 'react';

const DAYS = [
  { val: '1', name: 'วันจันทร์', badge: 'bg-yellow-100 text-yellow-800 border-yellow-300' },
  { val: '2', name: 'วันอังคาร', badge: 'bg-pink-100 text-pink-800 border-pink-300' },
  { val: '3', name: 'วันพุธ', badge: 'bg-green-100 text-green-800 border-green-300' },
  { val: '4', name: 'วันพฤหัสบดี', badge: 'bg-orange-100 text-orange-800 border-orange-300' },
  { val: '5', name: 'วันศุกร์', badge: 'bg-sky-100 text-sky-800 border-sky-300' },
  { val: '6', name: 'วันเสาร์', badge: 'bg-purple-100 text-purple-800 border-purple-300' },
  { val: '0', name: 'วันอาทิตย์', badge: 'bg-red-100 text-red-800 border-red-300' },
];

export default function App() {
  const [tab, setTab] = useState('tasks');

  // --- 1. State งานที่ต้องส่ง ---
  const [tasks, setTasks] = useState(() => JSON.parse(localStorage.getItem('tasks_v1') || '[]'));
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);

  // State ตัวกรองงาน (เฟส 2)
  const [filterStatus, setFilterStatus] = useState('pending');
  const [filterSubject, setFilterSubject] = useState('ALL');

  const syncGoogleClassroom = useGoogleLogin({
    prompt: 'select_account',
    scope: [
      ['https://www', 'googleapis', 'com/auth/classroom.courses.readonly'].join('.'),
      ['https://www', 'googleapis', 'com/auth/classroom.coursework.me.readonly'].join('.'),
    ].join(' '),
    onSuccess: async (tokenResponse) => {
      setIsSyncing(true);
      try {
        const headers = { Authorization: `Bearer ${tokenResponse.access_token}` };
        const baseUrl = ['https://classroom', 'googleapis', 'com/v1'].join('.');

        const coursesRes = await fetch(`${baseUrl}/courses?courseStates=ACTIVE`, { headers });
        const coursesData = await coursesRes.json();
        const courses = coursesData.courses || [];

        let importedTasks = [];

        for (const course of courses) {
          const [workRes, subRes] = await Promise.all([
            fetch(`${baseUrl}/courses/${course.id}/courseWork`, { headers }),
            fetch(`${baseUrl}/courses/${course.id}/courseWork/-/studentSubmissions?userId=me`, { headers }),
          ]);

          const workData = await workRes.json();
          const subData = await subRes.json();

          const works = workData.courseWork || [];
          const submissions = subData.studentSubmissions || [];

          const subMap = new Map();
          submissions.forEach((s) => {
            const isSubmitted = s.state === 'TURNED_IN' || s.state === 'RETURNED';
            subMap.set(s.courseWorkId, isSubmitted);
          });

          for (const work of works) {
            let dueStr = '';
            if (work.dueDate) {
              const { year, month, day } = work.dueDate;
              const hours = work.dueTime?.hours ?? 23;
              const minutes = work.dueTime?.minutes ?? 59;
              const utcDate = new Date(Date.UTC(year, month - 1, day, hours, minutes));
              const tzOffset = utcDate.getTimezoneOffset() * 60000;
              dueStr = new Date(utcDate - tzOffset).toISOString().slice(0, 16);
            } else {
              const nextWeek = new Date(Date.now() + 7 * 86400000);
              const tzOffset = nextWeek.getTimezoneOffset() * 60000;
              dueStr = new Date(nextWeek - tzOffset).toISOString().slice(0, 16);
            }

            importedTasks.push({
              id: `gc_${work.id}`,
              title: work.title,
              subject: course.name,
              dueDate: dueStr,
              done: subMap.get(work.id) || false,
            });
          }
        }

        setTasks((prev) => {
          const importedMap = new Map(importedTasks.map((t) => [t.id, t]));
          const updatedPrev = prev.map((t) => {
            if (importedMap.has(t.id)) {
              const fresh = importedMap.get(t.id);
              return { ...t, title: fresh.title, dueDate: fresh.dueDate, done: fresh.done || t.done };
            }
            return t;
          });

          const existingIds = new Set(prev.map((t) => t.id));
          const uniqueNew = importedTasks.filter((t) => !existingIds.has(t.id));
          return [...updatedPrev, ...uniqueNew].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
        });

        alert(`✅ ซิงค์ข้อมูลและอัปเดตสถานะส่งงานสำเร็จ! (พบ ${courses.length} รายวิชา)`);
      } catch (error) {
        console.error('Classroom Sync Error:', error);
        alert('❌ เกิดข้อผิดพลาดในการดึงข้อมูลจาก Google Classroom');
      } finally {
        setIsSyncing(false);
      }
    },
    onError: () => alert('❌ เข้าสู่ระบบ Google ไม่สำเร็จ'),
  });

  useEffect(() => {
    localStorage.setItem('tasks_v1', JSON.stringify(tasks));
  }, [tasks]);

  const addTask = (e) => {
    e.preventDefault();
    if (!title.trim() || !subject.trim() || !dueDate) return;
    const item = { id: Date.now(), title: title.trim(), subject: subject.trim(), dueDate, done: false };
    setTasks([...tasks, item].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)));
    setTitle('');
    setSubject('');
    setDueDate('');
  };

  const getTaskStatus = (due, done) => {
    if (done) return { text: 'ส่งเรียบร้อย', css: 'bg-gray-200 text-gray-600' };
    const hrs = (new Date(due) - new Date()) / 36e5;
    if (hrs < 0) return { text: 'เลยกำหนดส่ง!', css: 'bg-red-600 text-white font-bold' };
    if (hrs <= 24) return { text: 'ด่วน! < 24 ชม.', css: 'bg-orange-500 text-white font-semibold' };
    if (hrs <= 72) return { text: 'ภายใน 3 วัน', css: 'bg-yellow-400 text-yellow-900' };
    return { text: 'ยังมีเวลา', css: 'bg-emerald-100 text-emerald-800' };
  };

  // --- 2. State ตารางเรียน & เวลาเข้าเรียน ---
  const [classes, setClasses] = useState(() => JSON.parse(localStorage.getItem('classes_v1') || '[]'));
  const [cName, setCName] = useState('');
  const [day, setDay] = useState('1');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [room, setRoom] = useState('');
  const [total, setTotal] = useState(15);
  const [maxAbs, setMaxAbs] = useState(3);

  useEffect(() => {
    localStorage.setItem('classes_v1', JSON.stringify(classes));
  }, [classes]);

  const onTotalChange = (v) => {
    const n = Math.max(1, Number(v) || 1);
    setTotal(n);
    setMaxAbs(Math.floor(n * 0.2));
  };

  const addClass = (e) => {
    e.preventDefault();
    if (!cName.trim() || !start || !end) return;
    const item = {
      id: Date.now(),
      name: cName.trim(),
      day,
      start,
      end,
      room: room.trim() || 'ไม่ระบุห้อง',
      total: Number(total) || 15,
      abs: 0,
      maxAbs: Number(maxAbs) || 0,
    };
    const sorted = [...classes, item].sort((a, b) => {
      const dA = a.day === '0' ? 7 : Number(a.day);
      const dB = b.day === '0' ? 7 : Number(b.day);
      return dA !== dB ? dA - dB : a.start.localeCompare(b.start);
    });
    setClasses(sorted);
    setCName('');
    setStart('');
    setEnd('');
    setRoom('');
    setTotal(15);
    setMaxAbs(3);
  };

  const changeAbs = (id, delta) => {
    setClasses(
      classes.map((c) => {
        if (c.id !== id) return c;
        const nextAbs = Math.min(c.total, Math.max(0, c.abs + delta));
        const rem = c.maxAbs - nextAbs;
        const pct = (((c.total - nextAbs) / c.total) * 100).toFixed(1);
        if (delta > 0 && nextAbs > c.abs) {
          if (rem < 0) alert(`🚨 อันตราย! "${c.name}" ขาดเกินโควตาแล้ว (${nextAbs}/${c.maxAbs}) เหลือเวลาเรียน ${pct}%`);
          else if (rem === 0) alert(`⚠️ เตือน! "${c.name}" โควตาขาดครบ ${c.maxAbs} ครั้งแล้ว ห้ามขาดอีก!`);
          else alert(`📌 ขาดเรียน "${c.name}" | เหลือโควตาขาดอีก ${rem} ครั้ง (เวลาเรียน ${pct}%)`);
        }
        return { ...c, abs: nextAbs };
      })
    );
  };

  const changeSetting = (id, field, delta) => {
    setClasses(
      classes.map((c) => {
        if (c.id !== id) return c;
        if (field === 'total') {
          const nextTotal = Math.max(1, c.total + delta);
          return { ...c, total: nextTotal, abs: Math.min(c.abs, nextTotal) };
        }
        const nextMax = Math.min(c.total, Math.max(0, c.maxAbs + delta));
        return { ...c, maxAbs: nextMax };
      })
    );
  };

  // --- คำนวณข้อมูล Dashboard & ตัวกรอง (เฟส 2) ---
  const today = String(new Date().getDay());
  const pendingTasks = tasks.filter((t) => !t.done);
  const urgentTasksCount = pendingTasks.filter((t) => (new Date(t.dueDate) - new Date()) / 36e5 <= 24).length;
  const riskClassesCount = classes.filter((c) => c.maxAbs - c.abs <= 1).length;

  const uniqueSubjects = ['ALL', ...new Set(tasks.map((t) => t.subject))];
  const filteredTasks = tasks.filter((t) => {
    const matchStatus = filterStatus === 'all' ? true : filterStatus === 'pending' ? !t.done : t.done;
    const matchSubject = filterSubject === 'ALL' ? true : t.subject === filterSubject;
    return matchStatus && matchSubject;
  });
  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 text-slate-800">
      <div className="max-w-2xl mx-auto">
        <header className="text-center mb-6">
          <h1 className="text-3xl font-bold text-indigo-700">🎓 Student Planner</h1>
          <p className="text-slate-500 text-sm mt-1">ระบบจัดการงานที่ต้องส่ง & เช็กโควตาเวลาเข้าเรียน</p>
        </header>

        {/* Dashboard สรุปภาพรวม (เฟส 2) */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div
            onClick={() => {
              setTab('tasks');
              setFilterStatus('pending');
            }}
            className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm text-center cursor-pointer hover:border-orange-300"
          >
            <div className="text-xs text-slate-500">🔥 ด่วน (&lt;24 ชม.)</div>
            <div className={`text-2xl font-bold mt-1 ${urgentTasksCount > 0 ? 'text-orange-600' : 'text-slate-700'}`}>
              {urgentTasksCount}
            </div>
          </div>
          <div
            onClick={() => {
              setTab('tasks');
              setFilterStatus('pending');
            }}
            className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm text-center cursor-pointer hover:border-indigo-300"
          >
            <div className="text-xs text-slate-500">📌 งานค้างส่ง</div>
            <div className="text-2xl font-bold mt-1 text-indigo-600">{pendingTasks.length}</div>
          </div>
          <div
            onClick={() => setTab('schedule')}
            className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm text-center cursor-pointer hover:border-rose-300"
          >
            <div className="text-xs text-slate-500">⚠️ วิชาเสี่ยงขาด</div>
            <div className={`text-2xl font-bold mt-1 ${riskClassesCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {riskClassesCount}
            </div>
          </div>
        </div>

        <div className="flex justify-center mb-6">
          <button
            onClick={() => syncGoogleClassroom()}
            disabled={isSyncing}
            className="flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-700 font-medium px-4 py-2 rounded-xl shadow-sm border border-slate-300 cursor-pointer disabled:opacity-50"
          >
            <span>🔄</span>
            <span>{isSyncing ? 'กำลังซิงค์ข้อมูล & สถานะส่งงาน...' : 'ซิงค์งานจาก Google Classroom'}</span>
          </button>
        </div>

        <nav className="flex bg-white p-1.5 rounded-xl shadow-sm border border-slate-200 mb-6">
          <button
            onClick={() => setTab('tasks')}
            className={`flex-1 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
              tab === 'tasks' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            📚 งานที่ต้องส่ง ({pendingTasks.length})
          </button>
          <button
            onClick={() => setTab('schedule')}
            className={`flex-1 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
              tab === 'schedule' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            🗓️ ตารางเรียน & เวลาเรียน ({classes.length})
          </button>
        </nav>

        {tab === 'tasks' ? (
          <section>
            <form onSubmit={addTask} className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 mb-6">
              <h2 className="font-semibold mb-4">+ เพิ่มรายการงานใหม่</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="ชื่องาน (เช่น Lab 4)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                  required
                />
                <input
                  type="text"
                  placeholder="รายวิชา (เช่น Web Dev)"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                  required
                />
                <input
                  type="datetime-local"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="md:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <button className="mt-4 w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-lg font-medium cursor-pointer">
                บันทึกงาน
              </button>
            </form>

            {/* แถบตัวกรองงาน (เฟส 2) */}
            {tasks.length > 0 && (
              <div className="flex flex-wrap justify-between items-center gap-2 bg-white p-3 rounded-xl border border-slate-200 mb-4">
                <div className="flex gap-1.5 text-xs">
                  {[
                    { id: 'pending', label: `ค้างส่ง (${pendingTasks.length})` },
                    { id: 'all', label: `ทั้งหมด (${tasks.length})` },
                    { id: 'done', label: `ส่งแล้ว (${tasks.length - pendingTasks.length})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setFilterStatus(f.id)}
                      className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                        filterStatus === f.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <select
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                  className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white max-w-[180px]"
                >
                  <option value="ALL">ทุกรายวิชา</option>
                  {uniqueSubjects
                    .filter((s) => s !== 'ALL')
                    .map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="space-y-3">
              {filteredTasks.length === 0 && (
                <p className="bg-white p-8 rounded-xl text-center text-slate-400 border border-dashed">
                  {tasks.length === 0 ? 'ยังไม่มีงานค้างส่ง' : 'ไม่พบรายการงานตามตัวกรองที่เลือก'}
                </p>
              )}
              {filteredTasks.map((t) => {
                const st = getTaskStatus(t.dueDate, t.done);
                return (
                  <div
                    key={t.id}
                    className={`p-4 rounded-xl border flex justify-between items-center gap-4 ${
                      t.done ? 'bg-slate-50 opacity-60' : 'bg-white shadow-sm'
                    }`}
                  >
                    <div>
                      <div className="flex gap-2 mb-1">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                          {t.subject}
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${st.css}`}>{st.text}</span>
                      </div>
                      <h3 className={`font-semibold ${t.done ? 'line-through' : ''}`}>{t.title}</h3>
                      <p className="text-xs text-slate-500">
                        ส่ง: {new Date(t.dueDate).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}
                      </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => setTasks(tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500 text-white cursor-pointer"
                      >
                        {t.done ? 'ยกเลิก' : '✓ ส่งแล้ว'}
                      </button>
                      <button
                        onClick={() => setTasks(tasks.filter((x) => x.id !== t.id))}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-50 text-red-600 cursor-pointer"
                      >
                        ลบ
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          <section>
            <form onSubmit={addClass} className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 mb-6">
              <h2 className="font-semibold mb-4">+ เพิ่มวิชาเรียน & ตั้งจำนวนคาบ</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="ชื่อรายวิชา"
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                  required
                />
                <select
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {DAYS.map((d) => (
                    <option key={d.val} value={d.val}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">เวลาเริ่มเรียน</label>
                                    <input
                    type="time"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">เวลาเลิกเรียน</label>
                  <input
                    type="time"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <input
                  type="text"
                  placeholder="ห้องเรียน (ไม่บังคับ)"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  className="md:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                />
                <div>
                  <label className="block text-xs text-slate-500 mb-1">คาบเรียนทั้งหมด (ครั้ง/เทอม)</label>
                  <input
                    type="number"
                    min="1"
                    value={total}
                    onChange={(e) => onTotalChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">โควตาขาดได้สูงสุด (ปรับเองได้)</label>
                  <input
                    type="number"
                    min="0"
                    max={total}
                    value={maxAbs}
                    onChange={(e) => setMaxAbs(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>
              <button className="mt-4 w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-lg font-medium cursor-pointer">
                บันทึกวิชาเรียน
              </button>
            </form>

            <div className="space-y-3">
              {classes.length === 0 && (
                <p className="bg-white p-8 rounded-xl text-center text-slate-400 border border-dashed">
                  ยังไม่มีข้อมูลตารางเรียน
                </p>
              )}
              {classes.map((c) => {
                const dInfo = DAYS.find((d) => d.val === c.day);
                const rem = c.maxAbs - c.abs;
                const att = c.total - c.abs;
                const pct = ((att / c.total) * 100).toFixed(1);
                const barPct = c.maxAbs > 0 ? Math.min(100, (c.abs / c.maxAbs) * 100) : 100;

                let alertBox = {
                  text: `เหลือโควตาขาดได้อีก ${rem} ครั้ง (เข้าเรียน ${pct}%)`,
                  css: 'bg-emerald-50 text-emerald-700',
                  bar: 'bg-emerald-500',
                };
                if (rem < 0) {
                  alertBox = {
                    text: `🚨 เกินโควตา ${Math.abs(rem)} ครั้ง! เวลาเรียน ${pct}%`,
                    css: 'bg-red-100 text-red-800 font-bold',
                    bar: 'bg-red-600',
                  };
                } else if (rem === 0) {
                  alertBox = {
                    text: `⚠️ โควตาหมดแล้ว! ห้ามขาดอีก (เวลาเรียน ${pct}%)`,
                    css: 'bg-orange-100 text-orange-800 font-semibold',
                    bar: 'bg-orange-500',
                  };
                } else if (rem === 1) {
                  alertBox = {
                    text: `⚡ เหลือโควตาขาดได้อีก 1 ครั้งสุดท้าย (${pct}%)`,
                    css: 'bg-yellow-100 text-yellow-800 font-medium',
                    bar: 'bg-yellow-500',
                  };
                }

                return (
                  <div
                    key={c.id}
                    className={`p-5 rounded-xl border bg-white ${
                      c.day === today ? 'border-indigo-400 ring-2 ring-indigo-200' : 'border-slate-200 shadow-sm'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${dInfo?.badge}`}>
                            {dInfo?.name}
                          </span>
                          {c.day === today && (
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                              ✨ วันนี้
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-lg">{c.name}</h3>
                        <p className="text-xs text-slate-500">
                          ⏰ {c.start} - {c.end} น. | 📍 {c.room}
                        </p>
                      </div>
                      <button
                        onClick={() => setClasses(classes.filter((x) => x.id !== c.id))}
                        className="text-xs px-2.5 py-1 rounded bg-red-50 text-red-600 cursor-pointer"
                      >
                        ลบ
                      </button>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 mt-3">
                      <div className={`px-3 py-2 rounded-lg text-sm mb-2 ${alertBox.css}`}>{alertBox.text}</div>
                      <div className="w-full bg-slate-200 rounded-full h-2 mb-3 overflow-hidden">
                        <div className={`h-2 ${alertBox.bar}`} style={{ width: `${barPct}%` }} />
                      </div>

                      <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span>ขาดไปแล้ว:</span>
                          <button
                            onClick={() => changeAbs(c.id, -1)}
                            className="w-6 h-6 bg-slate-200 rounded font-bold cursor-pointer"
                          >
                            -
                          </button>
                          <span className="font-bold text-sm">{c.abs}</span>
                          <button
                            onClick={() => changeAbs(c.id, 1)}
                            className="px-2 py-1 bg-rose-500 text-white rounded cursor-pointer"
                          >
                            + บันทึกขาดเรียน
                          </button>
                        </div>
                        <span className="text-slate-500">
                          เข้าเรียน {att}/{c.total} คาบ
                        </span>
                      </div>

                      <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-slate-600 mt-2 pt-2 border-t border-slate-200">
                        <div className="flex items-center gap-1">
                          <span>คาบทั้งหมด:</span>
                          <button
                            onClick={() => changeSetting(c.id, 'total', -1)}
                            className="w-5 h-5 bg-white border rounded cursor-pointer"
                          >
                            -
                          </button>
                          <span className="font-bold px-1">{c.total}</span>
                          <button
                            onClick={() => changeSetting(c.id, 'total', 1)}
                            className="w-5 h-5 bg-white border rounded cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <span>โควตาขาดสูงสุด:</span>
                          <button
                            onClick={() => changeSetting(c.id, 'max', -1)}
                            className="w-5 h-5 bg-white border rounded cursor-pointer"
                          >
                            -
                          </button>
                          <span className="font-bold px-1">{c.maxAbs}</span>
                          <button
                            onClick={() => changeSetting(c.id, 'max', 1)}
                            className="w-5 h-5 bg-white border rounded cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

