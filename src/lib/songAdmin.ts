/** Adding, editing and deleting songs: only in the owner's dev setup, never on the deployed site. */
export const CAN_EDIT_SONGS = import.meta.env.DEV;
