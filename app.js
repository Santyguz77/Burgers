
const API_URL = 'https://giving-enclosure-johnston-thumbnails.trycloudflare.com/api';
const APP_TIMEZONE = 'America/Bogota';

const AppState = {
	isOnline: navigator.onLine,
	voter: null // No localstorage usage
};


const API = {
	async getAll(table, options = {}) {
		try {
			const { limit, offset, columns } = options;
			let query = '';
			const params = [];

			if (limit) params.push(`limit=${limit}`);
			if (offset) params.push(`offset=${offset}`);
			if (columns) params.push(`columns=${columns}`);

			if (params.length > 0) {
				query = `?${params.join('&')}`;
			}

			const response = await fetch(`${API_URL}/${table}${query}`);
			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}
			return await response.json();
		} catch (error) {
			console.error(`Error obteniendo ${table}:`, error);
			throw error;
		}
	},

	async getById(table, id) {
		try {
			const response = await fetch(`${API_URL}/${table}/${id}`);
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return await response.json();
		} catch (error) {
			console.error(`Error obteniendo ${table}/${id}:`, error);
			throw error;
		}
	},

	async save(table, items) {
		try {
			const response = await fetch(`${API_URL}/${table}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(items)
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return await response.json();
		} catch (error) {
			console.error(`Error guardando en ${table}:`, error);
			throw error;
		}
	},

	async update(table, id, item) {
		try {
			const response = await fetch(`${API_URL}/${table}/${id}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(item)
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return await response.json();
		} catch (error) {
			console.error(`Error actualizando ${table}/${id}:`, error);
			throw error;
		}
	},

	async delete(table, id) {
		try {
			const response = await fetch(`${API_URL}/${table}/${id}`, {
				method: 'DELETE'
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return await response.json();
		} catch (error) {
			console.error(`Error eliminando ${table}/${id}:`, error);
			throw error;
		}
	},

	async registerVoter(data) {
		const response = await fetch(`${API_URL}/auth/voter`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(data)
		});
		if (!response.ok) {
			const err = await response.json();
			throw new Error(err.error || 'Error al registrar');
		}
		return await response.json();
	},

	async submitVote(voterId, burgerId) {
		const response = await fetch(`${API_URL}/vote`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ voterId, burgerId })
		});
		if (!response.ok) {
			const err = await response.json();
			throw new Error(err.error || 'Error al votar');
		}
		return await response.json();
	},

	async getStandings() {
		const response = await fetch(`${API_URL}/stats/votes`);
		if (!response.ok) throw new Error('Error al obtener estadísticas');
		return await response.json();
	}
};

const Utils = {
	generateId() {
		return Date.now().toString(36) + Math.random().toString(36).substr(2);
	}
};

window.AppState = AppState;
window.API = API;
window.Utils = Utils;
