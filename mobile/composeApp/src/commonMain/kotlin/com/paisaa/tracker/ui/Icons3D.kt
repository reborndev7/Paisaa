package com.paisaa.tracker.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import com.paisaa.tracker.res.Res
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.painterResource
import com.paisaa.tracker.res.ic3d_art
import com.paisaa.tracker.res.ic3d_atm
import com.paisaa.tracker.res.ic3d_baby
import com.paisaa.tracker.res.ic3d_bandage
import com.paisaa.tracker.res.ic3d_bath
import com.paisaa.tracker.res.ic3d_beach
import com.paisaa.tracker.res.ic3d_bike
import com.paisaa.tracker.res.ic3d_bills
import com.paisaa.tracker.res.ic3d_bricks
import com.paisaa.tracker.res.ic3d_bus
import com.paisaa.tracker.res.ic3d_bus_front
import com.paisaa.tracker.res.ic3d_cafe
import com.paisaa.tracker.res.ic3d_cake
import com.paisaa.tracker.res.ic3d_camera
import com.paisaa.tracker.res.ic3d_car
import com.paisaa.tracker.res.ic3d_card
import com.paisaa.tracker.res.ic3d_cash
import com.paisaa.tracker.res.ic3d_cashback
import com.paisaa.tracker.res.ic3d_cheers
import com.paisaa.tracker.res.ic3d_cigarette
import com.paisaa.tracker.res.ic3d_cleaning
import com.paisaa.tracker.res.ic3d_commodity
import com.paisaa.tracker.res.ic3d_computer
import com.paisaa.tracker.res.ic3d_cupcake
import com.paisaa.tracker.res.ic3d_date
import com.paisaa.tracker.res.ic3d_diamond
import com.paisaa.tracker.res.ic3d_dice
import com.paisaa.tracker.res.ic3d_dining
import com.paisaa.tracker.res.ic3d_dna
import com.paisaa.tracker.res.ic3d_dog
import com.paisaa.tracker.res.ic3d_door
import com.paisaa.tracker.res.ic3d_dress
import com.paisaa.tracker.res.ic3d_education
import com.paisaa.tracker.res.ic3d_electricity
import com.paisaa.tracker.res.ic3d_emergency
import com.paisaa.tracker.res.ic3d_entertainment
import com.paisaa.tracker.res.ic3d_epf
import com.paisaa.tracker.res.ic3d_esop
import com.paisaa.tracker.res.ic3d_family
import com.paisaa.tracker.res.ic3d_fixed_deposit
import com.paisaa.tracker.res.ic3d_flowers
import com.paisaa.tracker.res.ic3d_food
import com.paisaa.tracker.res.ic3d_freelance
import com.paisaa.tracker.res.ic3d_games
import com.paisaa.tracker.res.ic3d_gift
import com.paisaa.tracker.res.ic3d_gold
import com.paisaa.tracker.res.ic3d_graduation
import com.paisaa.tracker.res.ic3d_grocery
import com.paisaa.tracker.res.ic3d_gym
import com.paisaa.tracker.res.ic3d_handbag
import com.paisaa.tracker.res.ic3d_health
import com.paisaa.tracker.res.ic3d_heart
import com.paisaa.tracker.res.ic3d_herb
import com.paisaa.tracker.res.ic3d_hospital
import com.paisaa.tracker.res.ic3d_house_building
import com.paisaa.tracker.res.ic3d_income
import com.paisaa.tracker.res.ic3d_investments
import com.paisaa.tracker.res.ic3d_juice
import com.paisaa.tracker.res.ic3d_keys
import com.paisaa.tracker.res.ic3d_laundry
import com.paisaa.tracker.res.ic3d_loan
import com.paisaa.tracker.res.ic3d_lunch
import com.paisaa.tracker.res.ic3d_mail
import com.paisaa.tracker.res.ic3d_makeup
import com.paisaa.tracker.res.ic3d_medal
import com.paisaa.tracker.res.ic3d_mic
import com.paisaa.tracker.res.ic3d_misc
import com.paisaa.tracker.res.ic3d_music
import com.paisaa.tracker.res.ic3d_net_banking
import com.paisaa.tracker.res.ic3d_noodles
import com.paisaa.tracker.res.ic3d_notes
import com.paisaa.tracker.res.ic3d_other_assets
import com.paisaa.tracker.res.ic3d_petrol
import com.paisaa.tracker.res.ic3d_pets
import com.paisaa.tracker.res.ic3d_phone_transfer
import com.paisaa.tracker.res.ic3d_pizza
import com.paisaa.tracker.res.ic3d_plant
import com.paisaa.tracker.res.ic3d_ppf
import com.paisaa.tracker.res.ic3d_printer
import com.paisaa.tracker.res.ic3d_recycle
import com.paisaa.tracker.res.ic3d_refund
import com.paisaa.tracker.res.ic3d_rent
import com.paisaa.tracker.res.ic3d_retirement
import com.paisaa.tracker.res.ic3d_ring
import com.paisaa.tracker.res.ic3d_ruler
import com.paisaa.tracker.res.ic3d_running
import com.paisaa.tracker.res.ic3d_salad
import com.paisaa.tracker.res.ic3d_salary
import com.paisaa.tracker.res.ic3d_scarf
import com.paisaa.tracker.res.ic3d_scooter
import com.paisaa.tracker.res.ic3d_self_care
import com.paisaa.tracker.res.ic3d_ship
import com.paisaa.tracker.res.ic3d_shopping
import com.paisaa.tracker.res.ic3d_silver
import com.paisaa.tracker.res.ic3d_snacks
import com.paisaa.tracker.res.ic3d_sneakers
import com.paisaa.tracker.res.ic3d_sofa
import com.paisaa.tracker.res.ic3d_sparkle
import com.paisaa.tracker.res.ic3d_sprout
import com.paisaa.tracker.res.ic3d_stethoscope
import com.paisaa.tracker.res.ic3d_sunglasses
import com.paisaa.tracker.res.ic3d_sushi
import com.paisaa.tracker.res.ic3d_target
import com.paisaa.tracker.res.ic3d_taxi
import com.paisaa.tracker.res.ic3d_theatre
import com.paisaa.tracker.res.ic3d_thermometer
import com.paisaa.tracker.res.ic3d_toiletries
import com.paisaa.tracker.res.ic3d_tools
import com.paisaa.tracker.res.ic3d_toothbrush
import com.paisaa.tracker.res.ic3d_top_hat
import com.paisaa.tracker.res.ic3d_train
import com.paisaa.tracker.res.ic3d_transfer
import com.paisaa.tracker.res.ic3d_travel
import com.paisaa.tracker.res.ic3d_trip
import com.paisaa.tracker.res.ic3d_trophy
import com.paisaa.tracker.res.ic3d_tv
import com.paisaa.tracker.res.ic3d_upi
import com.paisaa.tracker.res.ic3d_utilities
import com.paisaa.tracker.res.ic3d_wallet
import com.paisaa.tracker.res.ic3d_wine
import com.paisaa.tracker.res.ic3d_wrench

// Generated from the 3D icon set (ChatGPT renders, cut out, 144px WebP). Every emoji the app or the
// Settings picker can produce maps to a render; anything unknown falls back to the misc box.
private val EMOJI_3D: Map<String, DrawableResource> = mapOf(
    "📱" to Res.drawable.ic3d_upi,
    "🏧" to Res.drawable.ic3d_atm,
    "💵" to Res.drawable.ic3d_cash,
    "🌐" to Res.drawable.ic3d_net_banking,
    "👛" to Res.drawable.ic3d_wallet,
    "💳" to Res.drawable.ic3d_card,
    "🔁" to Res.drawable.ic3d_transfer,
    "🔄" to Res.drawable.ic3d_transfer,
    "🤝" to Res.drawable.ic3d_loan,
    "📈" to Res.drawable.ic3d_investments,
    "🍱" to Res.drawable.ic3d_lunch,
    "🍿" to Res.drawable.ic3d_snacks,
    "☕" to Res.drawable.ic3d_cafe,
    "🍔" to Res.drawable.ic3d_food,
    "🛒" to Res.drawable.ic3d_grocery,
    "⛽" to Res.drawable.ic3d_petrol,
    "🏍" to Res.drawable.ic3d_bike,
    "✈" to Res.drawable.ic3d_trip,
    "🧳" to Res.drawable.ic3d_travel,
    "🚌" to Res.drawable.ic3d_bus,
    "🚕" to Res.drawable.ic3d_taxi,
    "🏗" to Res.drawable.ic3d_house_building,
    "🧱" to Res.drawable.ic3d_bricks,
    "🏠" to Res.drawable.ic3d_rent,
    "🧾" to Res.drawable.ic3d_utilities,
    "⚡" to Res.drawable.ic3d_bills,
    "💑" to Res.drawable.ic3d_date,
    "❤" to Res.drawable.ic3d_heart,
    "👨‍👩‍👧" to Res.drawable.ic3d_family,
    "👨" to Res.drawable.ic3d_family,
    "👩" to Res.drawable.ic3d_family,
    "👧" to Res.drawable.ic3d_family,
    "🎁" to Res.drawable.ic3d_gift,
    "🧘" to Res.drawable.ic3d_self_care,
    "🛍" to Res.drawable.ic3d_shopping,
    "💊" to Res.drawable.ic3d_health,
    "🎬" to Res.drawable.ic3d_entertainment,
    "💼" to Res.drawable.ic3d_salary,
    "💻" to Res.drawable.ic3d_freelance,
    "📚" to Res.drawable.ic3d_education,
    "💰" to Res.drawable.ic3d_income,
    "📦" to Res.drawable.ic3d_misc,
    "💸" to Res.drawable.ic3d_cashback,
    "↩" to Res.drawable.ic3d_refund,
    "🏦" to Res.drawable.ic3d_fixed_deposit,
    "🪙" to Res.drawable.ic3d_gold,
    "🥈" to Res.drawable.ic3d_silver,
    "🛢" to Res.drawable.ic3d_commodity,
    "🛟" to Res.drawable.ic3d_emergency,
    "🪺" to Res.drawable.ic3d_retirement,
    "🏢" to Res.drawable.ic3d_epf,
    "🏛" to Res.drawable.ic3d_ppf,
    "📜" to Res.drawable.ic3d_esop,
    "📊" to Res.drawable.ic3d_other_assets,
    "🍕" to Res.drawable.ic3d_pizza,
    "🚬" to Res.drawable.ic3d_cigarette,
    "🍷" to Res.drawable.ic3d_wine,
    "🧃" to Res.drawable.ic3d_juice,
    "🍜" to Res.drawable.ic3d_noodles,
    "🥗" to Res.drawable.ic3d_salad,
    "🍣" to Res.drawable.ic3d_sushi,
    "🧁" to Res.drawable.ic3d_cupcake,
    "🍽" to Res.drawable.ic3d_dining,
    "🥂" to Res.drawable.ic3d_cheers,
    "🎂" to Res.drawable.ic3d_cake,
    "🧹" to Res.drawable.ic3d_cleaning,
    "🔑" to Res.drawable.ic3d_keys,
    "🪴" to Res.drawable.ic3d_plant,
    "💡" to Res.drawable.ic3d_electricity,
    "🚪" to Res.drawable.ic3d_door,
    "🪥" to Res.drawable.ic3d_toothbrush,
    "🧺" to Res.drawable.ic3d_laundry,
    "🛋" to Res.drawable.ic3d_sofa,
    "🛁" to Res.drawable.ic3d_bath,
    "🧴" to Res.drawable.ic3d_toiletries,
    "🚗" to Res.drawable.ic3d_car,
    "🚂" to Res.drawable.ic3d_train,
    "🛵" to Res.drawable.ic3d_scooter,
    "🚢" to Res.drawable.ic3d_ship,
    "🚍" to Res.drawable.ic3d_bus_front,
    "👗" to Res.drawable.ic3d_dress,
    "👟" to Res.drawable.ic3d_sneakers,
    "💍" to Res.drawable.ic3d_ring,
    "🕶" to Res.drawable.ic3d_sunglasses,
    "👜" to Res.drawable.ic3d_handbag,
    "🧣" to Res.drawable.ic3d_scarf,
    "💄" to Res.drawable.ic3d_makeup,
    "🎩" to Res.drawable.ic3d_top_hat,
    "🏥" to Res.drawable.ic3d_hospital,
    "🏋" to Res.drawable.ic3d_gym,
    "🩺" to Res.drawable.ic3d_stethoscope,
    "🧬" to Res.drawable.ic3d_dna,
    "🩹" to Res.drawable.ic3d_bandage,
    "🏃" to Res.drawable.ic3d_running,
    "🌡" to Res.drawable.ic3d_thermometer,
    "🎮" to Res.drawable.ic3d_games,
    "🎵" to Res.drawable.ic3d_music,
    "🎭" to Res.drawable.ic3d_theatre,
    "🎨" to Res.drawable.ic3d_art,
    "🏖" to Res.drawable.ic3d_beach,
    "🎯" to Res.drawable.ic3d_target,
    "🎲" to Res.drawable.ic3d_dice,
    "📺" to Res.drawable.ic3d_tv,
    "🎤" to Res.drawable.ic3d_mic,
    "💐" to Res.drawable.ic3d_flowers,
    "🐾" to Res.drawable.ic3d_pets,
    "👶" to Res.drawable.ic3d_baby,
    "🐶" to Res.drawable.ic3d_dog,
    "🎓" to Res.drawable.ic3d_graduation,
    "📝" to Res.drawable.ic3d_notes,
    "🖥" to Res.drawable.ic3d_computer,
    "🔧" to Res.drawable.ic3d_wrench,
    "🛠" to Res.drawable.ic3d_tools,
    "📷" to Res.drawable.ic3d_camera,
    "📐" to Res.drawable.ic3d_ruler,
    "🖨" to Res.drawable.ic3d_printer,
    "📬" to Res.drawable.ic3d_mail,
    "📲" to Res.drawable.ic3d_phone_transfer,
    "💎" to Res.drawable.ic3d_diamond,
    "🌿" to Res.drawable.ic3d_herb,
    "🌱" to Res.drawable.ic3d_sprout,
    "♻" to Res.drawable.ic3d_recycle,
    "🏆" to Res.drawable.ic3d_trophy,
    "🏅" to Res.drawable.ic3d_medal,
    "💫" to Res.drawable.ic3d_sparkle,
)

/** The 3D icon for an emoji (variation selectors ignored); unknown emoji get the misc box, never the emoji itself. */
fun icon3d(emoji: String?): DrawableResource = emoji?.replace("\uFE0F", "")?.let { EMOJI_3D[it] } ?: Res.drawable.ic3d_misc

@Composable
fun Icon3DImage(res: DrawableResource, size: Dp, modifier: Modifier = Modifier) = Image(painterResource(res), null, modifier.size(size))

/** Payment-mode emoji by name, same rules as the backend (bff/db/userDb.js). */
fun modeEmoji(label: String): String {
    val l = label.lowercase()
    return when {
        Regex("\\bupi\\b|gpay|phonepe|paytm").containsMatchIn(l) -> "📱"
        Regex("atm|withdraw").containsMatchIn(l) -> "🏧"
        "cash" in l -> "💵"
        Regex("net.?bank|neft|rtgs|imps").containsMatchIn(l) -> "🌐"
        "wallet" in l -> "👛"
        else -> "💳"
    }
}

/** Holdings asset kind → emoji, as in frontend/src/utils/wealth.js. */
fun assetEmoji(kind: String): String = when (kind) {
    "fd" -> "🏦"; "nps" -> "🪺"; "epf" -> "🏢"; "ppf" -> "🏛"; "esop", "rsu" -> "📜"; "gold" -> "🪙"; "silver" -> "🥈"
    "commodity" -> "🛢"; "real_estate" -> "🏠"; "cash" -> "💵"; "emergency" -> "🛟"; else -> "📊"
}
