use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};
use mpl_core::{
    instructions::{CreateV1CpiBuilder, TransferV1CpiBuilder, UpdatePluginV1CpiBuilder},
    types::{PermanentFreezeDelegate, Plugin, PluginAuthority, PluginAuthorityPair},
};

declare_id!("7AkKRnBeB9Wb33ZTqmXnkeeze5gmbLRNPvoiuvyxwEyp");

const EVENT_SEED: &[u8] = b"event";
const TICKET_SEED: &[u8] = b"ticket";
const LISTING_SEED: &[u8] = b"resale";
const USDC_DECIMALS: u8 = 6;
const MAX_EVENT_TITLE_BYTES: usize = 96;
const MAX_METADATA_URI_BYTES: usize = 200;
const DEVNET_USDC_MINT: Pubkey = pubkey!("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

#[program]
pub mod pass_ticket {
    use super::*;

    pub fn create_event(
        ctx: Context<CreateEvent>,
        event_id: [u8; 32],
        title: String,
        metadata_uri: String,
        capacity: u32,
        price_usdc: u64,
        treasury: Pubkey,
    ) -> Result<()> {
        require!(event_id != [0; 32], PassError::InvalidEventId);
        validate_event_input(&title, &metadata_uri, capacity, price_usdc, treasury)?;
        require!(
            ctx.accounts.usdc_mint.decimals == USDC_DECIMALS,
            PassError::InvalidUsdcMint
        );

        let event = &mut ctx.accounts.event;
        event.organizer = ctx.accounts.organizer.key();
        event.event_id = event_id;
        event.title = title;
        event.metadata_uri = metadata_uri;
        event.treasury = treasury;
        event.usdc_mint = ctx.accounts.usdc_mint.key();
        event.capacity = capacity;
        event.minted = 0;
        event.price_usdc = price_usdc;
        event.bump = ctx.bumps.event;
        Ok(())
    }

    pub fn buy_ticket(ctx: Context<BuyTicket>) -> Result<()> {
        require!(
            ctx.accounts.event.minted < ctx.accounts.event.capacity,
            PassError::SoldOut
        );
        require!(
            ctx.accounts.usdc_mint.decimals == USDC_DECIMALS,
            PassError::InvalidUsdcMint
        );
        require!(
            ctx.accounts.buyer_token_account.owner == ctx.accounts.buyer.key(),
            PassError::TokenAccountOwnerMismatch
        );
        require!(
            ctx.accounts.treasury_token_account.owner == ctx.accounts.event.treasury,
            PassError::TreasuryMismatch
        );

        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.buyer_token_account.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.treasury_token_account.to_account_info(),
                    authority: ctx.accounts.buyer.to_account_info(),
                },
            ),
            ctx.accounts.event.price_usdc,
            ctx.accounts.usdc_mint.decimals,
        )?;

        let event_key = ctx.accounts.event.key();
        let organizer = ctx.accounts.event.organizer;
        let event_id = ctx.accounts.event.event_id;
        let bump = [ctx.accounts.event.bump];
        let event_seeds: &[&[u8]] = &[EVENT_SEED, organizer.as_ref(), event_id.as_ref(), &bump];
        let signer_seeds = &[event_seeds];
        let event_info = ctx.accounts.event.to_account_info();
        let buyer_info = ctx.accounts.buyer.to_account_info();
        let asset_info = ctx.accounts.asset.to_account_info();
        let system_program_info = ctx.accounts.system_program.to_account_info();
        let core_program_info = ctx.accounts.mpl_core_program.to_account_info();

        CreateV1CpiBuilder::new(&core_program_info)
            .asset(&asset_info)
            .authority(Some(&event_info))
            .payer(&buyer_info)
            .owner(Some(&buyer_info))
            .update_authority(Some(&event_info))
            .system_program(&system_program_info)
            .name(ctx.accounts.event.title.clone())
            .uri(ctx.accounts.event.metadata_uri.clone())
            .plugins(vec![PluginAuthorityPair {
                plugin: Plugin::PermanentFreezeDelegate(PermanentFreezeDelegate { frozen: false }),
                authority: Some(PluginAuthority::Address { address: event_key }),
            }])
            .invoke_signed(signer_seeds)?;

        let next_ticket_number = ctx
            .accounts
            .event
            .minted
            .checked_add(1)
            .ok_or(PassError::CounterOverflow)?;
        ctx.accounts.event.minted = next_ticket_number;

        let ticket = &mut ctx.accounts.ticket;
        ticket.event = event_key;
        ticket.asset = ctx.accounts.asset.key();
        ticket.ticket_number = next_ticket_number;
        ticket.checked_in = false;
        ticket.checked_in_at = 0;
        ticket.checked_in_by = Pubkey::default();
        ticket.bump = ctx.bumps.ticket;
        Ok(())
    }

    pub fn redeem_ticket(ctx: Context<RedeemTicket>) -> Result<()> {
        require!(!ctx.accounts.ticket.checked_in, PassError::AlreadyRedeemed);

        let organizer = ctx.accounts.event.organizer;
        let event_id = ctx.accounts.event.event_id;
        let bump = [ctx.accounts.event.bump];
        let event_seeds: &[&[u8]] = &[EVENT_SEED, organizer.as_ref(), event_id.as_ref(), &bump];
        let signer_seeds = &[event_seeds];
        let event_info = ctx.accounts.event.to_account_info();
        let asset_info = ctx.accounts.asset.to_account_info();
        let organizer_info = ctx.accounts.organizer.to_account_info();
        let system_program_info = ctx.accounts.system_program.to_account_info();
        let core_program_info = ctx.accounts.mpl_core_program.to_account_info();

        UpdatePluginV1CpiBuilder::new(&core_program_info)
            .asset(&asset_info)
            .payer(&organizer_info)
            .authority(Some(&event_info))
            .system_program(&system_program_info)
            .plugin(Plugin::PermanentFreezeDelegate(PermanentFreezeDelegate {
                frozen: true,
            }))
            .invoke_signed(signer_seeds)?;

        let ticket = &mut ctx.accounts.ticket;
        ticket.checked_in = true;
        ticket.checked_in_at = Clock::get()?.unix_timestamp;
        ticket.checked_in_by = ctx.accounts.organizer.key();
        Ok(())
    }

    pub fn list_ticket(ctx: Context<ListTicket>, price_usdc: u64) -> Result<()> {
        require!(price_usdc > 0, PassError::InvalidPrice);
        require!(!ctx.accounts.ticket.checked_in, PassError::AlreadyRedeemed);

        let seller_info = ctx.accounts.seller.to_account_info();
        let asset_info = ctx.accounts.asset.to_account_info();
        let listing_info = ctx.accounts.listing.to_account_info();
        let system_program_info = ctx.accounts.system_program.to_account_info();
        let core_program_info = ctx.accounts.mpl_core_program.to_account_info();

        TransferV1CpiBuilder::new(&core_program_info)
            .asset(&asset_info)
            .payer(&seller_info)
            .authority(Some(&seller_info))
            .new_owner(&listing_info)
            .system_program(Some(&system_program_info))
            .invoke()?;

        let listing = &mut ctx.accounts.listing;
        listing.event = ctx.accounts.event.key();
        listing.asset = ctx.accounts.asset.key();
        listing.seller = ctx.accounts.seller.key();
        listing.price_usdc = price_usdc;
        listing.bump = ctx.bumps.listing;
        Ok(())
    }

    pub fn buy_resale(ctx: Context<BuyResale>) -> Result<()> {
        require!(ctx.accounts.listing.price_usdc > 0, PassError::InvalidPrice);
        require!(!ctx.accounts.ticket.checked_in, PassError::AlreadyRedeemed);
        require!(
            ctx.accounts.buyer.key() != ctx.accounts.seller.key(),
            PassError::SelfPurchase
        );
        require!(
            ctx.accounts.buyer_token_account.owner == ctx.accounts.buyer.key(),
            PassError::TokenAccountOwnerMismatch
        );
        require!(
            ctx.accounts.seller_token_account.owner == ctx.accounts.seller.key(),
            PassError::ResaleSellerMismatch
        );

        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.buyer_token_account.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.seller_token_account.to_account_info(),
                    authority: ctx.accounts.buyer.to_account_info(),
                },
            ),
            ctx.accounts.listing.price_usdc,
            ctx.accounts.usdc_mint.decimals,
        )?;

        let asset_info = ctx.accounts.asset.to_account_info();
        let buyer_info = ctx.accounts.buyer.to_account_info();
        let listing_info = ctx.accounts.listing.to_account_info();
        let system_program_info = ctx.accounts.system_program.to_account_info();
        let core_program_info = ctx.accounts.mpl_core_program.to_account_info();
        let asset_key = ctx.accounts.listing.asset;
        let bump = [ctx.accounts.listing.bump];
        let listing_seeds: &[&[u8]] = &[LISTING_SEED, asset_key.as_ref(), &bump];

        TransferV1CpiBuilder::new(&core_program_info)
            .asset(&asset_info)
            .payer(&buyer_info)
            .authority(Some(&listing_info))
            .new_owner(&buyer_info)
            .system_program(Some(&system_program_info))
            .invoke_signed(&[listing_seeds])?;
        Ok(())
    }

    pub fn cancel_listing(ctx: Context<CancelListing>) -> Result<()> {
        require!(!ctx.accounts.ticket.checked_in, PassError::AlreadyRedeemed);

        let seller_info = ctx.accounts.seller.to_account_info();
        let asset_info = ctx.accounts.asset.to_account_info();
        let listing_info = ctx.accounts.listing.to_account_info();
        let system_program_info = ctx.accounts.system_program.to_account_info();
        let core_program_info = ctx.accounts.mpl_core_program.to_account_info();
        let asset_key = ctx.accounts.listing.asset;
        let bump = [ctx.accounts.listing.bump];
        let listing_seeds: &[&[u8]] = &[LISTING_SEED, asset_key.as_ref(), &bump];

        TransferV1CpiBuilder::new(&core_program_info)
            .asset(&asset_info)
            .payer(&seller_info)
            .authority(Some(&listing_info))
            .new_owner(&seller_info)
            .system_program(Some(&system_program_info))
            .invoke_signed(&[listing_seeds])?;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(event_id: [u8; 32])]
pub struct CreateEvent<'info> {
    #[account(mut)]
    pub organizer: Signer<'info>,
    #[account(
        init,
        payer = organizer,
        space = 8 + EventConfig::INIT_SPACE,
        seeds = [EVENT_SEED, organizer.key().as_ref(), event_id.as_ref()],
        bump
    )]
    pub event: Account<'info, EventConfig>,
    #[account(address = DEVNET_USDC_MINT)]
    pub usdc_mint: Account<'info, Mint>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyTicket<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(
        mut,
        seeds = [EVENT_SEED, event.organizer.as_ref(), event.event_id.as_ref()],
        bump = event.bump
    )]
    pub event: Account<'info, EventConfig>,
    #[account(
        init,
        payer = buyer,
        space = 8 + TicketRecord::INIT_SPACE,
        seeds = [TICKET_SEED, event.key().as_ref(), asset.key().as_ref()],
        bump
    )]
    pub ticket: Account<'info, TicketRecord>,
    #[account(mut)]
    pub asset: Signer<'info>,
    #[account(
        mut,
        constraint = buyer_token_account.owner == buyer.key(),
        constraint = buyer_token_account.mint == event.usdc_mint
    )]
    pub buyer_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        constraint = treasury_token_account.owner == event.treasury,
        constraint = treasury_token_account.mint == event.usdc_mint
    )]
    pub treasury_token_account: Account<'info, TokenAccount>,
    #[account(address = event.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    /// CHECK: The account address is constrained to the Metaplex Core program ID.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RedeemTicket<'info> {
    #[account(
        seeds = [EVENT_SEED, event.organizer.as_ref(), event.event_id.as_ref()],
        bump = event.bump
    )]
    pub event: Account<'info, EventConfig>,
    #[account(address = event.organizer)]
    pub organizer: Signer<'info>,
    #[account(
        mut,
        seeds = [TICKET_SEED, event.key().as_ref(), asset.key().as_ref()],
        bump = ticket.bump,
        has_one = event,
        has_one = asset
    )]
    pub ticket: Account<'info, TicketRecord>,
    /// CHECK: The ticket record binds this address and Core owns the asset account.
    #[account(mut, owner = mpl_core::ID)]
    pub asset: UncheckedAccount<'info>,
    /// CHECK: The account address is constrained to the Metaplex Core program ID.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ListTicket<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    #[account(
        seeds = [EVENT_SEED, event.organizer.as_ref(), event.event_id.as_ref()],
        bump = event.bump
    )]
    pub event: Account<'info, EventConfig>,
    #[account(
        seeds = [TICKET_SEED, event.key().as_ref(), asset.key().as_ref()],
        bump = ticket.bump,
        has_one = event,
        has_one = asset
    )]
    pub ticket: Account<'info, TicketRecord>,
    #[account(
        init,
        payer = seller,
        space = 8 + ResaleListing::INIT_SPACE,
        seeds = [LISTING_SEED, asset.key().as_ref()],
        bump
    )]
    pub listing: Account<'info, ResaleListing>,
    /// CHECK: The account address is constrained to the Metaplex Core program ID.
    #[account(mut, owner = mpl_core::ID)]
    pub asset: UncheckedAccount<'info>,
    /// CHECK: The account address is constrained to the Metaplex Core program ID.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyResale<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    /// CHECK: The listing binds this account as the USDC recipient.
    #[account(mut, address = listing.seller)]
    pub seller: UncheckedAccount<'info>,
    #[account(
        seeds = [EVENT_SEED, event.organizer.as_ref(), event.event_id.as_ref()],
        bump = event.bump
    )]
    pub event: Account<'info, EventConfig>,
    #[account(
        seeds = [TICKET_SEED, event.key().as_ref(), asset.key().as_ref()],
        bump = ticket.bump,
        has_one = event,
        has_one = asset
    )]
    pub ticket: Account<'info, TicketRecord>,
    #[account(
        mut,
        close = seller,
        seeds = [LISTING_SEED, asset.key().as_ref()],
        bump = listing.bump,
        has_one = event,
        has_one = asset,
        has_one = seller
    )]
    pub listing: Account<'info, ResaleListing>,
    /// CHECK: The account address is constrained to the Metaplex Core program ID.
    #[account(mut, owner = mpl_core::ID)]
    pub asset: UncheckedAccount<'info>,
    #[account(
        mut,
        constraint = buyer_token_account.owner == buyer.key(),
        constraint = buyer_token_account.mint == event.usdc_mint
    )]
    pub buyer_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        constraint = seller_token_account.owner == seller.key(),
        constraint = seller_token_account.mint == event.usdc_mint
    )]
    pub seller_token_account: Account<'info, TokenAccount>,
    #[account(address = event.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    /// CHECK: The account address is constrained to the Metaplex Core program ID.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CancelListing<'info> {
    #[account(mut, address = listing.seller)]
    pub seller: Signer<'info>,
    #[account(
        seeds = [EVENT_SEED, event.organizer.as_ref(), event.event_id.as_ref()],
        bump = event.bump
    )]
    pub event: Account<'info, EventConfig>,
    #[account(
        seeds = [TICKET_SEED, event.key().as_ref(), asset.key().as_ref()],
        bump = ticket.bump,
        has_one = event,
        has_one = asset
    )]
    pub ticket: Account<'info, TicketRecord>,
    #[account(
        mut,
        close = seller,
        seeds = [LISTING_SEED, asset.key().as_ref()],
        bump = listing.bump,
        has_one = event,
        has_one = asset,
        has_one = seller
    )]
    pub listing: Account<'info, ResaleListing>,
    /// CHECK: The account address is constrained to the Metaplex Core program ID.
    #[account(mut, owner = mpl_core::ID)]
    pub asset: UncheckedAccount<'info>,
    /// CHECK: The account address is constrained to the Metaplex Core program ID.
    #[account(address = mpl_core::ID)]
    pub mpl_core_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[account]
#[derive(InitSpace)]
pub struct EventConfig {
    pub organizer: Pubkey,
    pub event_id: [u8; 32],
    pub treasury: Pubkey,
    pub usdc_mint: Pubkey,
    pub capacity: u32,
    pub minted: u32,
    pub price_usdc: u64,
    pub bump: u8,
    #[max_len(MAX_EVENT_TITLE_BYTES)]
    pub title: String,
    #[max_len(MAX_METADATA_URI_BYTES)]
    pub metadata_uri: String,
}

#[account]
#[derive(InitSpace)]
pub struct TicketRecord {
    pub event: Pubkey,
    pub asset: Pubkey,
    pub ticket_number: u32,
    pub checked_in: bool,
    pub checked_in_at: i64,
    pub checked_in_by: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct ResaleListing {
    pub event: Pubkey,
    pub asset: Pubkey,
    pub seller: Pubkey,
    pub price_usdc: u64,
    pub bump: u8,
}

#[error_code]
pub enum PassError {
    #[msg("Event ID cannot be all zeroes.")]
    InvalidEventId,
    #[msg("Event title is empty or too long.")]
    InvalidEventTitle,
    #[msg("Metadata URI is invalid or too long.")]
    InvalidMetadataUri,
    #[msg("Ticket supply must be positive.")]
    InvalidCapacity,
    #[msg("USDC price must be greater than zero.")]
    InvalidPrice,
    #[msg("The configured treasury cannot be the default address.")]
    InvalidTreasury,
    #[msg("The configured mint is not Devnet USDC with six decimals.")]
    InvalidUsdcMint,
    #[msg("Event ticket supply is exhausted.")]
    SoldOut,
    #[msg("The source token account is not owned by the buyer.")]
    TokenAccountOwnerMismatch,
    #[msg("The destination token account is not owned by the event treasury.")]
    TreasuryMismatch,
    #[msg("Ticket counter overflow.")]
    CounterOverflow,
    #[msg("This ticket has already been checked in.")]
    AlreadyRedeemed,
    #[msg("A wallet cannot buy its own listing.")]
    SelfPurchase,
    #[msg("The seller token account is not owned by the listing seller.")]
    ResaleSellerMismatch,
}

fn validate_event_input(
    title: &str,
    metadata_uri: &str,
    capacity: u32,
    price_usdc: u64,
    treasury: Pubkey,
) -> Result<()> {
    require!(
        !title.trim().is_empty() && title.len() <= MAX_EVENT_TITLE_BYTES,
        PassError::InvalidEventTitle
    );
    require!(
        metadata_uri.len() <= MAX_METADATA_URI_BYTES
            && (metadata_uri.starts_with("https://")
                || metadata_uri.starts_with("ipfs://")
                || metadata_uri.starts_with("ar://")
                || metadata_uri.starts_with("http://localhost:3000/")
                || metadata_uri.starts_with("http://127.0.0.1:3000/")),
        PassError::InvalidMetadataUri
    );
    require!(capacity > 0, PassError::InvalidCapacity);
    require!(price_usdc > 0, PassError::InvalidPrice);
    require!(treasury != Pubkey::default(), PassError::InvalidTreasury);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_input_requires_valid_capacity_price_and_metadata() {
        let treasury = Pubkey::new_unique();
        assert!(validate_event_input(
            "PASS Demo",
            "https://example.com/pass.json",
            10,
            1_000_000,
            treasury
        )
        .is_ok());
        assert!(
            validate_event_input("", "https://example.com/pass.json", 10, 1, treasury).is_err()
        );
        assert!(validate_event_input("PASS Demo", "javascript:alert(1)", 10, 1, treasury).is_err());
        assert!(
            validate_event_input("PASS Demo", "https://example.com/pass.json", 0, 1, treasury)
                .is_err()
        );
        assert!(validate_event_input(
            "PASS Demo",
            "https://example.com/pass.json",
            10,
            0,
            treasury
        )
        .is_err());
    }
}
