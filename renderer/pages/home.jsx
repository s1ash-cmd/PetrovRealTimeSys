import Head from 'next/head';
import React from 'react';
import {
  CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';

import { FluidProp } from '../utils/FluidProp';
import { NonStationaryModel } from '../utils/NonStationaryModel';
import { PipelineData } from '../utils/PipelineData';
import { StationaryModel } from '../utils/StationaryModel';

export default function HomePage() {
  const [activeTab, setActiveTab] = React.useState('monitor');
  const [data, setData] = React.useState(null);
  const [isRunning, setIsRunning] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [stepCount, setStepCount] = React.useState(0);
  const [chartData, setChartData] = React.useState([]);
  const [history, setHistory] = React.useState([]);
  const [sessions, setSessions] = React.useState([]);
  const [error, setError] = React.useState(null);
  const [stationaryResults, setStationaryResults] = React.useState(null);
  const [logs, setLogs] = React.useState([]);

  const [maxSteps, setMaxSteps] = React.useState(10000);
  const [saveInterval, setSaveInterval] = React.useState(10);
  const [delay, setDelay] = React.useState(30);

  const [pLeft, setPLeft] = React.useState(5.48);
  const [pRight, setPRight] = React.useState(0.92);

  const [scheduleTime, setScheduleTime] = React.useState('100');
  const [schedulePLeft, setSchedulePLeft] = React.useState('');
  const [schedulePRight, setSchedulePRight] = React.useState('');
  const [scheduledChanges, setScheduledChanges] = React.useState([]);

  const [showTable, setShowTable] = React.useState(false);
  const [selectedLayer, setSelectedLayer] = React.useState('current');

  const [modelParams, setModelParams] = React.useState({
    L: 106600,
    D_outer: 0.630,
    delta: 0.008,
    epsilon: 0.00018,
    rho20: 842.40,
    nu20: 25e-6,
    nu50: 4.20e-6,
    c: 1000,
    T: 5.8 + 273.15,
    Pn: 5.48e6,
    Pk: 0.92e6,
    N: 108,
    friction_formula: 0,
    k_local: 1.0
  });

  const modelRef = React.useRef(null);
  const timerRef = React.useRef(null);
  const isRunningRef = React.useRef(false);
  const saveIntervalRef = React.useRef(saveInterval);
  const maxStepsRef = React.useRef(maxSteps);
  const delayRef = React.useRef(delay);

  React.useEffect(() => { saveIntervalRef.current = saveInterval; }, [saveInterval]);
  React.useEffect(() => { maxStepsRef.current = maxSteps; }, [maxSteps]);
  React.useEffect(() => { delayRef.current = delay; }, [delay]);

  const addLog = React.useCallback((message, type = 'info') => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs(prev => [...prev, { timestamp, message, type }].slice(-50));
    console.log(`[${timestamp}] ${message}`);
  }, []);

  const loadSessionsFromCSV = React.useCallback(() => {
    try {
      const saved = localStorage.getItem('pipeline_sessions');
      if (saved) {
        setSessions(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Ошибка загрузки сессий:', e);
    }
  }, []);

  const saveSessionToCSV = React.useCallback((sessionData) => {
    const newSession = {
      id: Date.now(),
      timestamp: new Date().toISOString(),
      params: modelParams,
      history: sessionData
    };

    const updated = [newSession, ...sessions].slice(0, 20);
    setSessions(updated);
    localStorage.setItem('pipeline_sessions', JSON.stringify(updated));
    addLog(`Сессия #${newSession.id} сохранена`, 'success');
  }, [modelParams, sessions, addLog]);

  const exportHistoryToCSV = React.useCallback(() => {
    if (history.length === 0) {
      addLog('История пуста', 'warning');
      return;
    }

    const headers = ['time_s', 'P_start_MPa', 'P_end_MPa', 'v_avg_ms'];
    const rows = history.map(snap => [
      snap.time.toFixed(6),
      (snap.P_Start / 1e6).toFixed(6),
      (snap.P_End / 1e6).toFixed(6),
      (snap.v.reduce((a, b) => a + b) / snap.v.length).toFixed(6)
    ]);

    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    downloadFile(csv, `history_${Date.now()}.csv`, 'text/csv');
    addLog('История экспортирована в CSV', 'success');
  }, [history, addLog]);

  const exportStationaryToCSV = React.useCallback(() => {
    if (!stationaryResults) {
      addLog('Нет стационарных результатов', 'warning');
      return;
    }

    const headers = ['i', 'x_m', 'x_km', 'P_Pa', 'P_MPa', 'v_ms'];
    const rows = stationaryResults.x.map((xVal, i) => [
      i,
      xVal.toFixed(2),
      (xVal / 1000).toFixed(4),
      stationaryResults.P[i].toFixed(2),
      (stationaryResults.P[i] / 1e6).toFixed(6),
      stationaryResults.v[i].toFixed(6)
    ]);

    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    downloadFile(csv, `stationary_${Date.now()}.csv`, 'text/csv');
    addLog('Стационарные результаты экспортированы', 'success');
  }, [stationaryResults, addLog]);

  const downloadFile = (content, filename, type) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleInitialize = React.useCallback(() => {
    try {
      setError(null);
      addLog('Инициализация модели...', 'info');

      const pipeData = new PipelineData();
      pipeData.L = modelParams.L;
      pipeData.D = modelParams.D_outer;
      pipeData.wall = modelParams.delta;
      pipeData.d = modelParams.D_outer - 2 * modelParams.delta;
      pipeData.delta = modelParams.epsilon;
      pipeData.epsilon = modelParams.epsilon / (modelParams.D_outer - 2 * modelParams.delta);
      pipeData.Pn = modelParams.Pn;
      pipeData.Pk = modelParams.Pk;
      pipeData.N_segments = modelParams.N;
      pipeData.friction_formula = modelParams.friction_formula;
      pipeData.k_local = modelParams.k_local;
      pipeData.c = modelParams.c;
      pipeData.rho20 = modelParams.rho20;
      pipeData.nu20 = modelParams.nu20;
      pipeData.nu50 = modelParams.nu50;
      pipeData.T = modelParams.T;

      const fluid = new FluidProp(pipeData);

      const stationaryModel = new StationaryModel(pipeData, fluid);
      stationaryModel.create_grid();
      stationaryModel.calculate_velocity();
      stationaryModel.calculate_distribution();
      const stationaryRes = stationaryModel.get_results_dict();

      setStationaryResults(stationaryRes);

      const formattedData = stationaryRes.x.map((xVal, index) => ({
        km: parseFloat((xVal / 1000).toFixed(2)),
        pressure: parseFloat((stationaryRes.P[index] / 1e6).toFixed(3)),
        velocity: parseFloat(stationaryRes.v[index].toFixed(4))
      }));
      setChartData(formattedData);

      const nsModel = new NonStationaryModel(pipeData, fluid, stationaryRes);
      modelRef.current = nsModel;

      setPLeft(pipeData.Pn / 1e6);
      setPRight(pipeData.Pk / 1e6);

      setData(pipeData);
      setCurrentTime(0);
      setStepCount(0);
      if (history.length === 0) {
        setHistory([]);
      }
      setScheduledChanges([]);
      setSelectedLayer('current');

      addLog(`Стационар: v=${stationaryRes.v_result.toFixed(4)} м/с, Re=${stationaryRes.Re.toFixed(0)}, λ=${stationaryRes.lam.toFixed(6)}`, 'success');

    } catch (err) {
      console.error(err);
      setError(err.message);
      addLog(`Ошибка: ${err.message}`, 'error');
    }
  }, [modelParams, addLog, history.length]);

  const stopSimulation = React.useCallback(() => {
    addLog('Остановка симуляции', 'info');
    isRunningRef.current = false;
    setIsRunning(false);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [addLog]);

  const updateChart = React.useCallback((model) => {
    const formattedData = model.x.map((xVal, index) => ({
      km: parseFloat((xVal / 1000).toFixed(2)),
      pressure: parseFloat((model.P[index] / 1e6).toFixed(3)),
      velocity: parseFloat(model.v[index].toFixed(4))
    }));
    setChartData(formattedData);
  }, []);

  const runStep = React.useCallback(() => {
    if (!isRunningRef.current || !modelRef.current) return;

    try {
      const model = modelRef.current;
      model.apply_scheduled_changes();

      const currentPLeft = model.P_Start / 1e6;
      const currentPRight = model.P_End / 1e6;

      if (Math.abs(currentPLeft - pLeft) > 0.01) {
        setPLeft(currentPLeft);
        addLog(`Расписание: P_Start=${currentPLeft.toFixed(2)} МПа`, 'warning');
      }
      if (Math.abs(currentPRight - pRight) > 0.01) {
        setPRight(currentPRight);
        addLog(`Расписание: P_End=${currentPRight.toFixed(2)} МПа`, 'warning');
      }

      model.step();

      setCurrentTime(model.time);
      setStepCount(model.step_count);

      if (model.step_count % saveIntervalRef.current === 0) {
        model.save_state();
        setHistory([...model.get_history()]);
      }

      updateChart(model);

      if (model.step_count >= maxStepsRef.current) {
        addLog('Достигнут максимум шагов', 'warning');
        stopSimulation();
        return;
      }

      timerRef.current = setTimeout(() => runStep(), delayRef.current);

    } catch (err) {
      console.error(err);
      setError(err.message);
      addLog(`Ошибка: ${err.message}`, 'error');
      stopSimulation();
    }
  }, [pLeft, pRight, addLog, updateChart, stopSimulation]);

  const startSimulation = React.useCallback(() => {
    if (!modelRef.current) {
      setError("Сначала инициализируйте модель");
      return;
    }
    addLog('Запуск нестационарного расчета', 'info');
    isRunningRef.current = true;
    setIsRunning(true);
    runStep();
  }, [addLog, runStep]);

  const handleToggleSimulation = React.useCallback(() => {
    if (isRunningRef.current) {
      stopSimulation();
      if (history.length > 0) {
        saveSessionToCSV(history);
      }
    } else {
      startSimulation();
    }
  }, [stopSimulation, startSimulation, history, saveSessionToCSV]);

  const handleReset = React.useCallback(() => {
    stopSimulation();
    if (modelRef.current) {
      modelRef.current.clear_scheduled_changes();
    }
    setHistory([]);
    handleInitialize();
    addLog('Сброс к стационарному состоянию', 'info');
  }, [stopSimulation, handleInitialize, addLog]);

  const handlePLeftChange = React.useCallback((newValue) => {
    setPLeft(newValue);
    if (modelRef.current) {
      modelRef.current.set_boundary_conditions(newValue * 1e6, null);
      addLog(`P вход изменено на ${newValue.toFixed(2)} МПа`, 'info');
    }
  }, [addLog]);

  const handlePRightChange = React.useCallback((newValue) => {
    setPRight(newValue);
    if (modelRef.current) {
      modelRef.current.set_boundary_conditions(null, newValue * 1e6);
      addLog(`P выход изменено на ${newValue.toFixed(2)} МПа`, 'info');
    }
  }, [addLog]);

  const handleAddSchedule = React.useCallback(() => {
    try {
      const time = parseFloat(scheduleTime);
      const pL = schedulePLeft.trim() ? parseFloat(schedulePLeft) * 1e6 : null;
      const pR = schedulePRight.trim() ? parseFloat(schedulePRight) * 1e6 : null;

      if (isNaN(time) || time < 0) {
        alert("Некорректное время");
        return;
      }

      if (!pL && !pR) {
        alert("Укажите хотя бы одно давление");
        return;
      }

      if (modelRef.current) {
        modelRef.current.add_scheduled_change(time, pL, pR);
      }

      const text = `t=${time}с: ${pL ? `Pн=${(pL / 1e6).toFixed(2)}МПа` : ''} ${pR ? `Pк=${(pR / 1e6).toFixed(2)}МПа` : ''}`;
      setScheduledChanges(prev => [...prev, { time, text }]);

      setSchedulePLeft('');
      setSchedulePRight('');

      addLog(`Добавлено: ${text}`, 'info');
    } catch (err) {
      alert("Ошибка: " + err.message);
    }
  }, [scheduleTime, schedulePLeft, schedulePRight, addLog]);

  const handleClearSchedule = React.useCallback(() => {
    if (modelRef.current) {
      modelRef.current.clear_scheduled_changes();
    }
    setScheduledChanges([]);
    addLog('Расписание очищено', 'info');
  }, [addLog]);

  const getTableData = () => {
    let x, P, v;

    if (selectedLayer === 'current') {
      if (isRunning && modelRef.current) {
        x = modelRef.current.x;
        P = modelRef.current.P;
        v = modelRef.current.v;
      } else if (stationaryResults) {
        x = stationaryResults.x;
        P = stationaryResults.P;
        v = stationaryResults.v;
      } else {
        return [];
      }
    } else {
      const snap = history[parseInt(selectedLayer)];
      if (!snap) return [];
      x = modelRef.current?.x || stationaryResults?.x || [];
      P = snap.P;
      v = snap.v;
    }

    return x.map((xVal, i) => ({
      i,
      x_km: (xVal / 1000).toFixed(4),
      P_MPa: (P[i] / 1e6).toFixed(6),
      v_ms: v[i].toFixed(6)
    }));
  };

  const handleLoadSession = React.useCallback((session) => {
    if (isRunning) {
      alert('Остановите симуляцию перед загрузкой');
      return;
    }

    console.log('Загружаем сессию:', session);

    setModelParams(session.params);

    if (session.history && session.history.length > 0) {
      setHistory(session.history);
      addLog(`Восстановлена история: ${session.history.length} записей`, 'success');
    }

    setActiveTab('monitor');

    setTimeout(() => {
      handleInitialize();
      addLog(`Загружена сессия #${session.id}`, 'info');
    }, 100);
  }, [isRunning, addLog, handleInitialize]);

  React.useEffect(() => {
    loadSessionsFromCSV();
    handleInitialize();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <React.Fragment>
      <Head>
        <title>Петров Д. АС-22-04</title>
      </Head>

      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-6 pt-6">
          <div className="flex gap-2">
            <TabButton
              active={activeTab === 'monitor'}
              onClick={() => setActiveTab('monitor')}
            >
              Мониторинг
            </TabButton>
            <TabButton
              active={activeTab === 'settings'}
              onClick={() => setActiveTab('settings')}
            >
              Настройки
            </TabButton>
            <TabButton
              active={activeTab === 'history'}
              onClick={() => setActiveTab('history')}
            >
              История сессий
            </TabButton>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 py-6">
          {activeTab === 'monitor' && (
            <MonitorTab
              isRunning={isRunning}
              chartData={chartData}
              stationaryResults={stationaryResults}
              history={history}
              logs={logs}
              pLeft={pLeft}
              pRight={pRight}
              maxSteps={maxSteps}
              saveInterval={saveInterval}
              delay={delay}
              scheduledChanges={scheduledChanges}
              scheduleTime={scheduleTime}
              schedulePLeft={schedulePLeft}
              schedulePRight={schedulePRight}
              error={error}
              showTable={showTable}
              setShowTable={setShowTable}
              selectedLayer={selectedLayer}
              setSelectedLayer={setSelectedLayer}
              getTableData={getTableData}
              modelRef={modelRef}
              onToggleSimulation={handleToggleSimulation}
              onReset={handleReset}
              onInitialize={handleInitialize}
              onPLeftChange={handlePLeftChange}
              onPRightChange={handlePRightChange}
              setMaxSteps={setMaxSteps}
              setSaveInterval={setSaveInterval}
              setDelay={setDelay}
              setScheduleTime={setScheduleTime}
              setSchedulePLeft={setSchedulePLeft}
              setSchedulePRight={setSchedulePRight}
              onAddSchedule={handleAddSchedule}
              onClearSchedule={handleClearSchedule}
              onExportHistory={exportHistoryToCSV}
              onExportStationary={exportStationaryToCSV}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              modelParams={modelParams}
              setModelParams={setModelParams}
              onApply={handleInitialize}
              isRunning={isRunning}
            />
          )}

          {activeTab === 'history' && (
            <HistoryTab
              sessions={sessions}
              isRunning={isRunning}
              onLoadSession={handleLoadSession}
            />
          )}
        </div>
      </div>
    </React.Fragment>
  );
}

function MonitorTab({
  isRunning, chartData, stationaryResults, history, logs,
  pLeft, pRight, maxSteps, saveInterval, delay, scheduledChanges,
  scheduleTime, schedulePLeft, schedulePRight, error,
  showTable, setShowTable, selectedLayer, setSelectedLayer, getTableData, modelRef,
  onToggleSimulation, onReset, onInitialize,
  onPLeftChange, onPRightChange,
  setMaxSteps, setSaveInterval, setDelay,
  setScheduleTime, setSchedulePLeft, setSchedulePRight,
  onAddSchedule, onClearSchedule,
  onExportHistory, onExportStationary
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="space-y-6">
        <Panel title="Управление">
          <div className="space-y-3">
            <ActionButton
              onClick={onInitialize}
              disabled={isRunning}
              variant="blue"
            >
              Инициализация
            </ActionButton>

            <ActionButton
              onClick={onToggleSimulation}
              disabled={!stationaryResults}
              variant={isRunning ? 'red' : 'green'}
            >
              {isRunning ? 'Остановить' : 'Запустить'}
            </ActionButton>

            <ActionButton
              onClick={onReset}
              disabled={isRunning}
              variant="gray"
            >
              Сброс
            </ActionButton>
          </div>
        </Panel>

        <Panel title="Граничные условия (в реальном времени)">
          <div className="space-y-4">
            <SliderControl
              label="P вход"
              value={pLeft}
              onChange={onPLeftChange}
              min={0.1}
              max={10}
              step={0.01}
              unit="МПа"
            />
            <SliderControl
              label="P выход"
              value={pRight}
              onChange={onPRightChange}
              min={0.1}
              max={10}
              step={0.01}
              unit="МПа"
            />
          </div>
        </Panel>

        <Panel title="Параметры симуляции">
          <div className="space-y-3">
            <InputControl
              label="Макс. шагов"
              value={maxSteps}
              onChange={(e) => setMaxSteps(Number(e.target.value))}
              disabled={isRunning}
            />
            <InputControl
              label="Интервал сохранения"
              value={saveInterval}
              onChange={(e) => setSaveInterval(Number(e.target.value))}
              disabled={isRunning}
            />
            <InputControl
              label="Задержка (мс)"
              value={delay}
              onChange={(e) => setDelay(Number(e.target.value))}
              disabled={isRunning}
            />
          </div>
        </Panel>

        <Panel title="Расписание ГУ">
          <div className="space-y-3">
            <InputControl
              label="Время (с)"
              value={scheduleTime}
              onChange={(e) => setScheduleTime(e.target.value)}
            />
            <InputControl
              label="P вход (МПа)"
              value={schedulePLeft}
              onChange={(e) => setSchedulePLeft(e.target.value)}
              placeholder="не менять"
            />
            <InputControl
              label="P выход (МПа)"
              value={schedulePRight}
              onChange={(e) => setSchedulePRight(e.target.value)}
              placeholder="не менять"
            />

            <div className="flex gap-2">
              <button
                onClick={onAddSchedule}
                className="flex-1 bg-blue-500 hover:bg-blue-600 text-white py-2 rounded-lg text-sm font-semibold transition"
              >
                Добавить
              </button>
              <button
                onClick={onClearSchedule}
                className="flex-1 bg-gray-500 hover:bg-gray-600 text-white py-2 rounded-lg text-sm font-semibold transition"
              >
                Очистить
              </button>
            </div>

            <div className="mt-3 space-y-1 max-h-32 overflow-y-auto">
              {scheduledChanges.length === 0 ? (
                <div className="text-gray-500 text-sm italic text-center py-2">Нет изменений</div>
              ) : (
                scheduledChanges.map((item, idx) => (
                  <div key={idx} className="bg-blue-50 border border-blue-200 rounded px-3 py-2 text-sm text-blue-700">
                    {item.text}
                  </div>
                ))
              )}
            </div>
          </div>
        </Panel>

        <Panel title="Экспорт данных">
          <div className="space-y-2">
            <ActionButton
              onClick={onExportStationary}
              disabled={!stationaryResults}
              variant="indigo"
              small
            >
              Стационар → CSV
            </ActionButton>
            <ActionButton
              onClick={onExportHistory}
              disabled={history.length === 0}
              variant="indigo"
              small
            >
              История → CSV
            </ActionButton>
          </div>
        </Panel>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <div className="text-red-700 text-sm font-medium">Ошибка: {error}</div>
          </div>
        )}
      </div>

      <div className="lg:col-span-2 space-y-6">
        {stationaryResults && !isRunning && (
          <Panel title="Стационарное состояние">
            <div className="grid grid-cols-4 gap-4">
              <StatusCard label="Скорость" value={stationaryResults.v_result.toFixed(4)} unit="м/с" />
              <StatusCard label="Re" value={stationaryResults.Re.toFixed(0)} unit="" />
              <StatusCard label="λ" value={stationaryResults.lam.toFixed(6)} unit="" />
              <StatusCard label="Итераций" value={stationaryResults.iterations} unit="" />
            </div>
          </Panel>
        )}

        <Panel title="Визуализация данных">
          <div className="border-b border-gray-200 mb-4">
            <div className="flex gap-2">
              <button
                onClick={() => setShowTable(false)}
                className={`px-4 py-2 text-sm font-medium ${!showTable
                  ? 'border-b-2 border-blue-600 text-blue-600'
                  : 'text-gray-600 hover:text-gray-800'
                  }`}
              >
                Графики
              </button>
              <button
                onClick={() => setShowTable(true)}
                className={`px-4 py-2 text-sm font-medium ${showTable
                  ? 'border-b-2 border-blue-600 text-blue-600'
                  : 'text-gray-600 hover:text-gray-800'
                  }`}
              >
                Таблица точек
              </button>
            </div>
          </div>

          {!showTable ? (
            <>
              <div className="space-y-6">
                <div>
                  <h4 className="font-bold text-gray-700 mb-3 text-sm">Распределение давления P(x)</h4>
                  <div className="h-64 border rounded-lg bg-white">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis
                          dataKey="km"
                          stroke="#6b7280"
                          label={{ value: 'Длина (км)', position: 'insideBottom', offset: -5, fill: '#6b7280' }}
                        />
                        <YAxis
                          stroke="#6b7280"
                          domain={[0, 10]}
                          label={{ value: 'P (МПа)', angle: -90, position: 'insideLeft', fill: '#6b7280' }}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                          labelStyle={{ color: '#374151' }}
                        />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="pressure"
                          name="Давление"
                          stroke="#3b82f6"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-gray-700 mb-3 text-sm">Скорость потока v(x)</h4>
                  <div className="h-64 border rounded-lg bg-white">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis
                          dataKey="km"
                          stroke="#6b7280"
                          label={{ value: 'Длина (км)', position: 'insideBottom', offset: -5, fill: '#6b7280' }}
                        />
                        <YAxis
                          stroke="#6b7280"
                          domain={[0, 3]}
                          label={{ value: 'v (м/с)', angle: -90, position: 'insideLeft', fill: '#6b7280' }}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                          labelStyle={{ color: '#374151' }}
                        />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="velocity"
                          name="Скорость"
                          stroke="#10b981"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="mb-4 flex gap-3 items-center">
                <label className="text-sm font-medium text-gray-700">Выбрать слой:</label>
                <select
                  value={selectedLayer}
                  onChange={(e) => setSelectedLayer(e.target.value)}
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                >
                  <option value="current">Текущий</option>
                  {history.map((snap, idx) => (
                    <option key={idx} value={idx}>
                      t = {snap.time.toFixed(3)} с
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-[600px] overflow-auto border rounded-lg">
                <table className="w-full text-sm">
                  <thead className="bg-gray-100 sticky top-0">
                    <tr>
                      <th className="px-4 py-2 text-left border-b font-semibold">№</th>
                      <th className="px-4 py-2 text-left border-b font-semibold">x (км)</th>
                      <th className="px-4 py-2 text-left border-b font-semibold">P (МПа)</th>
                      <th className="px-4 py-2 text-left border-b font-semibold">v (м/с)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {getTableData().map((row, idx) => (
                      <tr key={idx} className="border-b hover:bg-gray-50">
                        <td className="px-4 py-2 text-gray-700">{row.i}</td>
                        <td className="px-4 py-2 font-mono text-blue-600">{row.x_km}</td>
                        <td className="px-4 py-2 font-mono text-gray-700">{row.P_MPa}</td>
                        <td className="px-4 py-2 font-mono text-gray-700">{row.v_ms}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Panel>

        {history.length > 0 && (
          <Panel title={`История расчета (${history.length} записей)`}>
            <div className="max-h-64 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-100 sticky top-0">
                  <tr>
                    <th className="px-4 py-2 text-left text-gray-700 font-semibold">Время (с)</th>
                    <th className="px-4 py-2 text-left text-gray-700 font-semibold">P вход (МПа)</th>
                    <th className="px-4 py-2 text-left text-gray-700 font-semibold">P выход (МПа)</th>
                    <th className="px-4 py-2 text-left text-gray-700 font-semibold">v средн. (м/с)</th>
                  </tr>
                </thead>
                <tbody>
                  {history.reverse().map((snap, idx) => (
                    <tr key={idx} className="border-t border-gray-200 hover:bg-gray-50">
                      <td className="px-4 py-2 font-mono text-blue-600">{snap.time.toFixed(2)}</td>
                      <td className="px-4 py-2 text-gray-700">{(snap.P_Start / 1e6).toFixed(3)}</td>
                      <td className="px-4 py-2 text-gray-700">{(snap.P_End / 1e6).toFixed(3)}</td>
                      <td className="px-4 py-2 text-gray-700">
                        {(snap.v.reduce((a, b) => a + b) / snap.v.length).toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        <Panel title="Системные логи">
          <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-xs">
            {logs.slice(-20).reverse().map((log, idx) => (
              <div
                key={idx}
                className={`p-2 rounded ${log.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' :
                  log.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' :
                    log.type === 'warning' ? 'bg-yellow-50 text-yellow-700 border border-yellow-200' :
                      'bg-gray-50 text-gray-700 border border-gray-200'
                  }`}
              >
                <span className="text-gray-500">[{log.timestamp}]</span> {log.message}
              </div>
            ))}
            {logs.length === 0 && (
              <div className="text-gray-500 text-center py-4">Нет логов</div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function SettingsTab({ modelParams, setModelParams, onApply, isRunning }) {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <Panel title="Параметры трубопровода">
        <div className="grid grid-cols-2 gap-4">
          <SettingInput
            label="Длина L (м)"
            value={modelParams.L}
            onChange={(v) => setModelParams({ ...modelParams, L: v })}
          />
          <SettingInput
            label="Внешний диаметр D (м)"
            value={modelParams.D_outer}
            onChange={(v) => setModelParams({ ...modelParams, D_outer: v })}
          />
          <SettingInput
            label="Толщина стенки δ (м)"
            value={modelParams.delta}
            onChange={(v) => setModelParams({ ...modelParams, delta: v })}
          />
          <SettingInput
            label="Шероховатость ε (м)"
            value={modelParams.epsilon}
            onChange={(v) => setModelParams({ ...modelParams, epsilon: v })}
          />
        </div>
      </Panel>

      <Panel title="Свойства нефти">
        <div className="grid grid-cols-2 gap-4">
          <SettingInput
            label="Плотность при 20°C ρ₂₀ (кг/м³)"
            value={modelParams.rho20}
            onChange={(v) => setModelParams({ ...modelParams, rho20: v })}
          />
          <SettingInput
            label="Вязкость при 20°C ν₂₀ (м²/с)"
            value={modelParams.nu20}
            onChange={(v) => setModelParams({ ...modelParams, nu20: v })}
          />
          <SettingInput
            label="Вязкость при 50°C ν₅₀ (м²/с)"
            value={modelParams.nu50}
            onChange={(v) => setModelParams({ ...modelParams, nu50: v })}
          />
          <SettingInput
            label="Скорость звука c (м/с)"
            value={modelParams.c}
            onChange={(v) => setModelParams({ ...modelParams, c: v })}
          />
          <SettingInput
            label="Температура T (K)"
            value={modelParams.T}
            onChange={(v) => setModelParams({ ...modelParams, T: v })}
          />
        </div>
      </Panel>

      <Panel title="Граничные условия">
        <div className="grid grid-cols-2 gap-4">
          <SettingInput
            label="Давление начало Pн (Па)"
            value={modelParams.Pn}
            onChange={(v) => setModelParams({ ...modelParams, Pn: v })}
          />
          <SettingInput
            label="Давление конец Pк (Па)"
            value={modelParams.Pk}
            onChange={(v) => setModelParams({ ...modelParams, Pk: v })}
          />
        </div>
      </Panel>

      <Panel title="Расчетная сетка">
        <div className="grid grid-cols-2 gap-4">
          <SettingInput
            label="Число сегментов N"
            value={modelParams.N}
            onChange={(v) => setModelParams({ ...modelParams, N: v })}
            type="number"
          />
          <div>
            <label className="block text-sm text-gray-700 font-medium mb-2">Формула трения λ</label>
            <select
              value={modelParams.friction_formula}
              onChange={(e) => setModelParams({ ...modelParams, friction_formula: Number(e.target.value) })}
              className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2 text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value={0}>Стокс/Блазиус/Альтшуль (составная)</option>
              <option value={1}>Колбрук-Уайт (итерации)</option>
            </select>
          </div>
          <SettingInput
            label="Коэфф. местных сопр. k"
            value={modelParams.k_local}
            onChange={(v) => setModelParams({ ...modelParams, k_local: v })}
          />
        </div>
      </Panel>


      <div className="flex justify-end">
        <button
          onClick={onApply}
          disabled={isRunning}
          className="bg-green-600 hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white font-bold py-3 px-8 rounded-lg transition shadow-sm"
        >
          Применить и пересчитать
        </button>
      </div>
    </div>
  );
}

function HistoryTab({ sessions, isRunning, onLoadSession }) {
  const [selectedSession, setSelectedSession] = React.useState(null);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <Panel title="Сохраненные сессии">
        {sessions.length === 0 ? (
          <div className="text-center text-gray-500 py-12">
            <div className="text-4xl mb-4">📁</div>
            <div>Нет сохраненных сессий</div>
            <div className="text-xs mt-2 text-gray-400">Сессии автоматически сохраняются при остановке</div>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <div
                key={session.id}
                className={`border-2 rounded-lg p-4 transition cursor-pointer ${selectedSession?.id === session.id
                  ? 'bg-blue-50 border-blue-400'
                  : 'bg-gray-50 border-gray-200 hover:bg-gray-100'
                  }`}
                onClick={() => setSelectedSession(session)}
              >
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="font-bold text-gray-900">Сессия #{session.id}</div>
                    <div className="text-sm text-gray-600 mt-1">
                      {new Date(session.timestamp).toLocaleString('ru-RU')}
                    </div>
                    <div className="text-xs text-gray-500 mt-2">
                      {session.history?.length || 0} записей | L={session.params.L / 1000}км | N={session.params.N}
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onLoadSession(session);
                    }}
                    disabled={isRunning}
                    className="bg-blue-500 hover:bg-blue-600 disabled:bg-gray-400 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-sm font-semibold shadow-sm transition"
                  >
                    Загрузить
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {selectedSession && selectedSession.history && selectedSession.history.length > 0 && (
        <Panel title={`Результаты сессии #${selectedSession.id}`}>
          <div className="mb-3 text-sm text-gray-600">
            Кликните на сессию выше, затем нажмите "Загрузить" чтобы восстановить данные
          </div>
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 sticky top-0">
                <tr>
                  <th className="px-4 py-2 text-left font-semibold border-b">Время (с)</th>
                  <th className="px-4 py-2 text-left font-semibold border-b">P начало (МПа)</th>
                  <th className="px-4 py-2 text-left font-semibold border-b">P конец (МПа)</th>
                  <th className="px-4 py-2 text-left font-semibold border-b">v средн. (м/с)</th>
                </tr>
              </thead>
              <tbody>
                {selectedSession.history.map((snap, idx) => (
                  <tr key={idx} className="border-b hover:bg-gray-50">
                    <td className="px-4 py-2 font-mono text-blue-600">{snap.time.toFixed(3)}</td>
                    <td className="px-4 py-2 text-gray-700">{(snap.P_Start / 1e6).toFixed(3)}</td>
                    <td className="px-4 py-2 text-gray-700">{(snap.P_End / 1e6).toFixed(3)}</td>
                    <td className="px-4 py-2 text-gray-700">
                      {(snap.v.reduce((a, b) => a + b) / snap.v.length).toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}

function TabButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`px-6 py-3 rounded-t-lg font-semibold transition ${active
        ? 'bg-white text-gray-900 border-b-2 border-blue-500 shadow-sm'
        : 'bg-transparent text-gray-600 hover:text-gray-900 hover:bg-gray-100'
        }`}
    >
      {children}
    </button>
  );
}

function Panel({ title, children }) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg overflow-hidden shadow-sm">
      {title && (
        <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
          <h3 className="font-bold text-gray-900">{title}</h3>
        </div>
      )}
      <div className="p-4">
        {children}
      </div>
    </div>
  );
}

function ActionButton({ children, onClick, disabled, variant = 'blue', small }) {
  const variants = {
    blue: 'bg-blue-600 hover:bg-blue-700',
    green: 'bg-green-600 hover:bg-green-700',
    red: 'bg-red-600 hover:bg-red-700',
    gray: 'bg-gray-500 hover:bg-gray-600',
    indigo: 'bg-indigo-600 hover:bg-indigo-700'
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`w-full ${variants[variant]} disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold ${small ? 'py-2' : 'py-3'} px-4 rounded-lg transition shadow-sm`}
    >
      {children}
    </button>
  );
}

function SliderControl({ label, value, onChange, min, max, step, unit }) {
  return (
    <div>
      <div className="flex justify-between mb-2">
        <label className="text-sm text-gray-700 font-medium">{label}</label>
        <span className="text-sm font-bold text-blue-600">{value.toFixed(2)} {unit}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
      />
    </div>
  );
}

function InputControl({ label, value, onChange, placeholder, disabled }) {
  return (
    <div>
      <label className="block text-sm text-gray-700 font-medium mb-1">{label}</label>
      <input
        type="text"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-gray-900 text-sm disabled:opacity-50 disabled:cursor-not-allowed focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
      />
    </div>
  );
}

function StatusCard({ label, value, unit }) {
  return (
    <div className="bg-gray-50 rounded-lg p-3 border border-gray-200">
      <div className="text-xs text-gray-600 uppercase tracking-wider font-semibold">{label}</div>
      <div className="text-lg font-bold text-gray-900 mt-1">
        {value} <span className="text-sm text-gray-600">{unit}</span>
      </div>
    </div>
  );
}

function SettingInput({ label, value, onChange, type = 'number' }) {
  return (
    <div>
      <label className="block text-sm text-gray-700 font-medium mb-2">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(type === 'number' ? Number(e.target.value) : e.target.value)}
        className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2 text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
        step="any"
      />
    </div>
  );
}
