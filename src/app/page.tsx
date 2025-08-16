export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-24 bg-gradient-to-br from-primary-50 via-secondary-50 to-accent-50">
      <div className="text-center">
        <h1 className="text-6xl font-bold text-primary-500 mb-4">
          Las Recetas de Toti
        </h1>
        <p className="text-xl text-chocolate-700 mb-8">
          Advanced Recipe Management with AI
        </p>
        <div className="flex gap-4 justify-center">
          <div className="bg-white rounded-lg shadow-lg p-6 max-w-xs">
            <h2 className="text-2xl font-semibold text-primary-600 mb-2">🔍 Full-Text Search</h2>
            <p className="text-chocolate-600">Find recipes instantly with powerful search</p>
          </div>
          <div className="bg-white rounded-lg shadow-lg p-6 max-w-xs">
            <h2 className="text-2xl font-semibold text-secondary-600 mb-2">🧠 Vector Search</h2>
            <p className="text-chocolate-600">Discover similar recipes using AI</p>
          </div>
          <div className="bg-white rounded-lg shadow-lg p-6 max-w-xs">
            <h2 className="text-2xl font-semibold text-accent-600 mb-2">🤖 AI Agent</h2>
            <p className="text-chocolate-600">Get personalized cooking assistance</p>
          </div>
        </div>
      </div>
    </main>
  );
}