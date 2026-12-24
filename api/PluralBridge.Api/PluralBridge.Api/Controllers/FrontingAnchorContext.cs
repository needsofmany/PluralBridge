// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

namespace PluralBridge.Api.Controllers;

/// <summary>
/// Compatibility SystemId stored beside a new fronting interval's anchor.
/// The write batch in <see cref="AnchorMemberProfileSave"/> uses the same choice.
/// </summary>
internal static class FrontingAnchorContext
{
	/// <summary>
	/// Chooses the deprecated SystemId for a new interval.
	/// A system anchor stores that system. A group or place anchor stores the member's own system, which may be null.
	/// Placement is not consulted, and no anchor is invented.
	/// </summary>
	/// <param name="anchorObjectType">Authorized anchor type: system, group, or place.</param>
	/// <param name="anchorObjectId">Authorized anchor id.</param>
	/// <param name="memberSystemId">The member row's SystemId. Null when the member is systemless.</param>
	/// <returns>The SystemId value written with the anchor columns.</returns>
	/// <exception cref="ArgumentException">The anchor type is not system, group, or place, or the anchor id is empty.</exception>
	internal static Guid? CompatibilitySystemId(string anchorObjectType, Guid anchorObjectId, Guid? memberSystemId)
	{
		if (anchorObjectType is not ("system" or "group" or "place"))
		{
			throw new ArgumentException("Anchor type must be system, group, or place.", nameof(anchorObjectType));
		}

		if (anchorObjectId == Guid.Empty)
		{
			throw new ArgumentException("Anchor id is required.", nameof(anchorObjectId));
		}

		return anchorObjectType == "system" ? anchorObjectId : memberSystemId;
	}
}
