import {
  cancelMatchReservation,
  confirmNgoReceipt,
  getMatchById,
  listMatches,
} from '../services/matchService.js';
import {
  validateListMatchesQuery,
  validateMatchId,
} from '../validators/matchValidator.js';

export async function listMatchesController(req, res, next) {
  try {
    const filters = validateListMatchesQuery(req.query);
    const matches = await listMatches(req.supabase, req.user, filters);
    res.status(200).json({
      matches,
      pagination: {
        limit: filters.limit,
        offset: filters.offset,
        count: matches.length,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getMatchByIdController(req, res, next) {
  try {
    const matchId = validateMatchId(req.params.id);
    const match = await getMatchById(req.supabase, req.user, matchId);
    res.status(200).json({ match });
  } catch (error) {
    next(error);
  }
}

export async function cancelMatchController(req, res, next) {
  try {
    const matchId = validateMatchId(req.params.id);
    const reservation = await cancelMatchReservation(req.supabase, req.user, matchId);
    res.status(200).json({ reservation });
  } catch (error) {
    next(error);
  }
}

export async function confirmMatchReceiptController(req, res, next) {
  try {
    const matchId = validateMatchId(req.params.id);
    const match = await confirmNgoReceipt(req.supabase, req.user, matchId);
    res.status(200).json({ match });
  } catch (error) {
    next(error);
  }
}
