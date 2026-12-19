import React, { useState, useEffect, useCallback } from 'react';
import {
  Cloud,
  Database,
  ShieldCheck,
  Sparkles,
  Activity,
  Upload,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Send,
  Terminal,
  Server,
  Lock,
  Image as ImageIcon,
  Clock,
} from 'lucide-react';
import { apiRequest, BASE_URL } from '../services/api.js';

const ModeBadge = ({ mode }) => {
  const isLive = mode === 'aws-live';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
        isLive
          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
          : 'bg-amber-50 text-amber-800 border-amber-200'
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500' : 'bg-amber-500'}`}
      />
      {isLive ? 'AWS Live' : 'Fallback Ready'}
    </span>
  );
};

export const AwsCloudPage = () => {
  const [status, setStatus] = useState(null);
  const [monitoring, setMonitoring] = useState(null);
  const [cognitoDetails, setCognitoDetails] = useState(null);
  const [recentUploads, setRecentUploads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // S3 upload tester
  const [uploadMealType, setUploadMealType] = useState('lunch');
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);

  // Bedrock tester
  const [bedrockPrompt, setBedrockPrompt] = useState(
    'Give one concise high-protein breakfast tip for a desk worker.'
  );
  const [bedrockLoading, setBedrockLoading] = useState(false);
  const [bedrockReply, setBedrockReply] = useState(null);

  // CloudWatch filter & test event
  const [logLevelFilter, setLogLevelFilter] = useState('');
  const [emittingEvent, setEmittingEvent] = useState(false);

  const serverOrigin = BASE_URL.replace(/\/api\/?$/, '');

  const fetchAll = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      setError('');

      const [statusRes, monRes, cogRes, uploadsRes] = await Promise.all([
        apiRequest('/aws/status'),
        apiRequest(`/aws/monitoring?limit=30${logLevelFilter ? `&level=${logLevelFilter}` : ''}`),
        apiRequest('/aws/cognito/status'),
        apiRequest('/aws/s3/recent'),
      ]);

      if (statusRes.success) setStatus(statusRes);
      if (monRes.success) setMonitoring(monRes.monitoring);
      if (cogRes.success) setCognitoDetails(cogRes);
      if (uploadsRes.success) setRecentUploads(uploadsRes.uploads || []);
    } catch (err) {
      setError(err.message || 'Unable to load AWS Cloud status from backend.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [logLevelFilter]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleS3Upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      setUploadResult(null);
      const formData = new FormData();
      formData.append('image', file);
      formData.append('mealType', uploadMealType);

      const res = await apiRequest('/aws/s3/upload', {
        method: 'POST',
        body: formData,
      });
      setUploadResult(res);
      await fetchAll(true);
    } catch (err) {
      setUploadResult({ success: false, message: err.message });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleBedrockTest = async (e) => {
    e.preventDefault();
    if (!bedrockPrompt.trim()) return;
    try {
      setBedrockLoading(true);
      const res = await apiRequest('/aws/bedrock/test', {
        method: 'POST',
        body: JSON.stringify({ prompt: bedrockPrompt.trim() }),
      });
      setBedrockReply(res);
      await fetchAll(true);
    } catch (err) {
      setBedrockReply({ success: false, answer: err.message, provider: 'error' });
    } finally {
      setBedrockLoading(false);
    }
  };

  const handleEmitTestEvent = async (level = 'INFO') => {
    try {
      setEmittingEvent(true);
      await apiRequest('/aws/cloudwatch/test-event', {
        method: 'POST',
        body: JSON.stringify({
          level,
          message: `Test ${level} monitoring event emitted from VitaCare AWS Cloud Console.`,
        }),
      });
      await fetchAll(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setEmittingEvent(false);
    }
  };

  const formatUploadUrl = (url) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${serverOrigin}${url.startsWith('/') ? url : `/${url}`}`;
  };

  const services = status?.services || {};

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-800 bg-sky-50 px-3 py-1 rounded-full border border-sky-200">
            <Cloud className="w-3.5 h-3.5" />
            Amazon Web Services Integration
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-950 mt-2 tracking-tight">
            AWS Cloud Architecture Console
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Dual-mode integration for S3, Cognito, Bedrock, and CloudWatch — runs live when AWS credentials are configured and gracefully falls back locally during development.
          </p>
        </div>

        <button
          onClick={() => fetchAll(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gray-900 hover:bg-black text-white text-xs font-bold shadow-xs transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

        {/* 5 AWS Service Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* 1. Amazon S3 */}
        <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="w-10 h-10 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center border border-orange-100">
              <Database className="w-5 h-5" />
            </div>
            <ModeBadge mode={services.s3?.mode} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-gray-900">1. Amazon S3</h3>
            <p className="text-xs text-gray-500">Food image storage & presigned URLs</p>
          </div>
          <div className="text-[11px] text-gray-600 bg-gray-50 rounded-xl p-2.5 space-y-1 font-mono">
            <div>Region: {services.s3?.region || 'ap-south-1'}</div>
            <div className="truncate">Bucket: {services.s3?.bucket || 'not set (local fallback)'}</div>
          </div>
        </div>

        {/* 2. Amazon Cognito */}
        <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <ModeBadge mode={services.cognito?.mode} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-gray-900">2. Amazon Cognito</h3>
            <p className="text-xs text-gray-500">User Pool auth & JWT verification</p>
          </div>
          <div className="text-[11px] text-gray-600 bg-gray-50 rounded-xl p-2.5 space-y-1 font-mono">
            <div>Region: {services.cognito?.region || 'ap-south-1'}</div>
            <div>Pool: {services.cognito?.userPoolConfigured ? 'Configured' : 'not set (JWT fallback)'}</div>
          </div>
        </div>

        {/* 3. Amazon Bedrock */}
        <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
              <Sparkles className="w-5 h-5" />
            </div>
            <ModeBadge mode={services.bedrock?.mode} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-gray-900">3. Amazon Bedrock</h3>
            <p className="text-xs text-gray-500">AI wellness assistant (Converse API)</p>
          </div>
          <div className="text-[11px] text-gray-600 bg-gray-50 rounded-xl p-2.5 space-y-1 font-mono">
            <div>Region: {services.bedrock?.region || 'us-east-1'}</div>
            <div className="truncate" title={services.bedrock?.modelId}>
              Model: {services.bedrock?.modelId?.split('.')[1] || 'claude-3-5-sonnet'}
            </div>
          </div>
        </div>

        {/* 4. Amazon CloudWatch */}
        <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center border border-sky-100">
              <Activity className="w-5 h-5" />
            </div>
            <ModeBadge mode={services.cloudwatch?.mode} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-gray-900">4. Amazon CloudWatch</h3>
            <p className="text-xs text-gray-500">Monitoring, telemetry & error tracking</p>
          </div>
          <div className="text-[11px] text-gray-600 bg-gray-50 rounded-xl p-2.5 space-y-1 font-mono">
            <div>Region: {services.cloudwatch?.region || 'ap-south-1'}</div>
            <div className="truncate">Group: {services.cloudwatch?.logGroupName || '/vitacare/backend'}</div>
          </div>
        </div>

        {/* 5. AWS Lambda */}
        <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100">
              <Server className="w-5 h-5" />
            </div>
            <ModeBadge mode={services.lambda?.mode} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-gray-900">5. AWS Lambda</h3>
            <p className="text-xs text-gray-500">Background image & report jobs</p>
          </div>
          <div className="text-[11px] text-gray-600 bg-gray-50 rounded-xl p-2.5 space-y-1 font-mono">
            <div>Region: {services.lambda?.region || 'ap-south-1'}</div>
            <div className="truncate">Fn: {services.lambda?.imageProcessorFunction || 'handlers ready'}</div>
          </div>
        </div>
      </div>

      {!loading && !status?.credentialsConfigured && (
        <div className="p-4 sm:p-5 rounded-3xl bg-amber-50/70 border border-amber-200 flex items-start gap-3">
          <Server className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 leading-relaxed">
            <span className="font-bold text-amber-950 block mb-1">
              Running in Resilient Fallback Mode (AWS credentials not yet added to backend environment)
            </span>
            Add <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">AWS_ACCESS_KEY_ID</code>,{' '}
            <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">AWS_SECRET_ACCESS_KEY</code>,{' '}
            <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">AWS_S3_BUCKET</code>,{' '}
            <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">AWS_COGNITO_USER_POOL_ID</code>, and{' '}
            <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">AWS_COGNITO_CLIENT_ID</code> in{' '}
            <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">2_backend/.env</code> (or Render dashboard) to switch all four services to <strong>AWS Live</strong> mode.
          </div>
        </div>
      )}

      {/* Interactive Panels: S3 + Cognito + Bedrock */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* S3 Food Image Upload Tester */}
        <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-orange-600" />
            <h2 className="text-base font-extrabold text-gray-900">S3 Food Image Storage</h2>
          </div>
          <p className="text-xs text-gray-500">
            Test uploading a meal photo. When <code className="font-mono text-[11px]">AWS_S3_BUCKET</code> is set it stores directly in S3 with presigned URLs; otherwise it saves to local fallback storage.
          </p>

          <div className="flex items-center gap-2">
            <select
              value={uploadMealType}
              onChange={(e) => setUploadMealType(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold bg-gray-50 text-gray-800"
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="snacks">Snacks</option>
              <option value="dinner">Dinner</option>
            </select>

            <label className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload Meal Image'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleS3Upload}
                disabled={uploading}
              />
            </label>
          </div>

          {uploadResult && (
            <div
              className={`p-3 rounded-2xl text-xs border ${
                uploadResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                {uploadResult.success ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {uploadResult.upload?.storage === 's3' ? 'Stored in Amazon S3' : uploadResult.success ? 'Stored in Local Fallback' : 'Upload Error'}
              </div>
              <p className="mt-1 text-[11px]">{uploadResult.message}</p>
              {uploadResult.upload?.key && (
                <p className="mt-1 font-mono text-[10px] break-all opacity-80">
                  Key: {uploadResult.upload.key}
                </p>
              )}
            </div>
          )}

          {recentUploads.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-gray-100">
              <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Recent Uploads</span>
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                {recentUploads.slice(0, 4).map((u) => (
                  <div key={u.key} className="flex items-center gap-2.5 p-2 rounded-xl bg-gray-50 border border-gray-100 text-[11px]">
                    <img
                      src={formatUploadUrl(u.imageUrl)}
                      alt={u.mealType}
                      className="w-9 h-9 rounded-lg object-cover bg-gray-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-gray-800 capitalize flex items-center gap-1.5">
                        {u.mealType}
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${u.storage === 's3' ? 'bg-orange-100 text-orange-800' : 'bg-gray-200 text-gray-700'}`}>
                          {u.storage}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-gray-500 truncate">{u.key}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Cognito Authentication Details */}
        <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-extrabold text-gray-900">Cognito Authentication</h2>
          </div>
          <p className="text-xs text-gray-500">
            Session authentication supports Amazon Cognito User Pools (<code className="font-mono text-[11px]">USER_PASSWORD_AUTH</code> + <code className="font-mono text-[11px]">aws-jwt-verify</code>) with seamless local JWT fallback.
          </p>

          <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-4 space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-gray-600">Current User</span>
              <span className="font-bold text-gray-900 truncate max-w-[160px]">{cognitoDetails?.currentUserAuth?.email || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Session Provider</span>
              <span className="font-bold text-indigo-800 uppercase text-[11px]">
                {cognitoDetails?.currentUserAuth?.authProvider || 'local-jwt'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Cognito Linked</span>
              <span className="font-bold text-gray-900">
                {cognitoDetails?.currentUserAuth?.cognitoLinked ? 'Yes' : 'Not yet (local)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">User Pool</span>
              <span className="font-bold text-gray-900">
                {cognitoDetails?.cognito?.userPoolConfigured ? 'Configured' : 'Pending env setup'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Region</span>
              <span className="font-mono text-gray-800">{cognitoDetails?.cognito?.region || 'ap-south-1'}</span>
            </div>
          </div>

          <div className="text-[11px] text-gray-500 leading-relaxed">
            Endpoints active: <code className="font-mono text-gray-700">POST /api/auth/register</code>,{' '}
            <code className="font-mono text-gray-700">POST /api/auth/login</code>,{' '}
            <code className="font-mono text-gray-700">POST /api/auth/cognito/confirm</code>.
          </div>
        </div>

        {/* Bedrock AI Assistant Tester */}
        <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-extrabold text-gray-900">Bedrock AI Wellness Test</h2>
          </div>
          <p className="text-xs text-gray-500">
            Powers the AI Coach & Enquiry Assistant via AWS Bedrock&apos;s unified Converse API.
          </p>

          <form onSubmit={handleBedrockTest} className="space-y-2.5">
            <textarea
              value={bedrockPrompt}
              onChange={(e) => setBedrockPrompt(e.target.value)}
              rows={2}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs text-gray-900 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 resize-none"
              placeholder="Ask the Bedrock wellness assistant..."
            />
            <button
              type="submit"
              disabled={bedrockLoading || !bedrockPrompt.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {bedrockLoading ? 'Invoking Assistant...' : 'Test Bedrock Response'}
            </button>
          </form>

          {bedrockReply && (
            <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 text-xs space-y-2">
              <div className="flex items-center justify-between text-[10px] font-bold">
                <span className="text-emerald-800 uppercase">
                  {bedrockReply.provider === 'aws-bedrock' ? 'Amazon Bedrock Live' : 'Local Fallback'}
                </span>
                <span className="text-gray-500 font-mono">
                  {bedrockReply.latencyMs ? `${bedrockReply.latencyMs}ms` : ''}
                </span>
              </div>
              <p className="text-gray-800 leading-relaxed whitespace-pre-line">{bedrockReply.answer}</p>
              {bedrockReply.note && (
                <p className="text-[10px] text-amber-800">{bedrockReply.note}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* CloudWatch Monitoring & Error Tracking Panel */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-gray-950 flex items-center gap-2">
              <Terminal className="w-5 h-5 text-sky-600" />
              Amazon CloudWatch – Live Monitoring & Error Tracking
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Source: <span className="font-mono font-semibold text-gray-700">{monitoring?.source || 'local-buffer'}</span> •
              Log Group: <span className="font-mono font-semibold text-gray-700">{monitoring?.logGroupName || '/vitacare/backend'}</span> •
              Stream: <span className="font-mono font-semibold text-gray-700">{monitoring?.logStreamName || 'api'}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={logLevelFilter}
              onChange={(e) => setLogLevelFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold bg-gray-50"
            >
              <option value="">All Levels</option>
              <option value="INFO">INFO</option>
              <option value="WARN">WARN</option>
              <option value="ERROR">ERROR</option>
            </select>

            <button
              onClick={() => handleEmitTestEvent('INFO')}
              disabled={emittingEvent}
              className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
            >
              Emit Info Log
            </button>
            <button
              onClick={() => handleEmitTestEvent('ERROR')}
              disabled={emittingEvent}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
            >
              Test Error Alert
            </button>
          </div>
        </div>

        {/* Telemetry Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] font-bold text-gray-400 uppercase block">Requests</span>
            <span className="text-xl font-extrabold text-gray-900">{monitoring?.metrics?.totalRequests ?? 0}</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] font-bold text-gray-400 uppercase block">Error Rate</span>
            <span className="text-xl font-extrabold text-rose-600">{monitoring?.metrics?.errorRatePercent ?? 0}%</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] font-bold text-gray-400 uppercase block">Avg Latency</span>
            <span className="text-xl font-extrabold text-sky-700">{monitoring?.metrics?.avgLatencyMs ?? 0}ms</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] font-bold text-gray-400 uppercase block">S3 Uploads</span>
            <span className="text-xl font-extrabold text-orange-600">{monitoring?.metrics?.s3Uploads ?? 0}</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] font-bold text-gray-400 uppercase block">Bedrock Calls</span>
            <span className="text-xl font-extrabold text-emerald-700">{monitoring?.metrics?.bedrockInvocations ?? 0}</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] font-bold text-gray-400 uppercase block">Memory (RSS)</span>
            <span className="text-xl font-extrabold text-gray-800">{monitoring?.metrics?.memoryUsageMb ?? 0} MB</span>
          </div>
        </div>

        {/* Log Stream */}
        <div className="rounded-2xl bg-gray-950 text-gray-100 p-4 font-mono text-[11px] max-h-72 overflow-y-auto space-y-1.5">
          {!monitoring?.events?.length ? (
            <div className="text-gray-400 py-6 text-center">No monitoring events logged yet.</div>
          ) : (
            monitoring.events.map((ev) => (
              <div key={ev.id} className="flex items-start gap-2.5 border-b border-gray-800/70 pb-1.5 last:border-none">
                <span className="text-gray-500 shrink-0 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                    ev.level === 'ERROR'
                      ? 'bg-rose-500/20 text-rose-300'
                      : ev.level === 'WARN'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {ev.level}
                </span>
                <span className="text-sky-300 shrink-0">[{ev.service}]</span>
                <span className="text-gray-200 break-all">{ev.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
